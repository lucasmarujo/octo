mod codex;

use std::borrow::Cow;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::launch::is_safe_session_id;
use crate::subagents::claude_project_slug;
use crate::util::rfc3339_to_ms;

pub const WINDOW_BYTES: u64 = 1024 * 1024;
pub const FIRST_WINDOW_BYTES: u64 = 8 * 1024 * 1024;
pub const MAX_ITEMS: usize = 240;
pub const PAGE_MAX_BYTES: usize = 256 * 1024;
pub const TEXT_MAX_CHARS: usize = 6_000;
pub const DETAIL_MAX_CHARS: usize = 160;
pub const BODY_MAX_LINES: usize = 48;
pub const LINE_MAX_CHARS: usize = 200;
const MAX_EARLIER_WINDOWS: usize = 16;
const PROJECTS_DIR: &str = "projects";
const TRANSCRIPT_SUFFIX: &str = ".jsonl";
const USER: &str = "user";
const USER_TYPE: &str = "\"type\":\"user\"";
const ASSISTANT_TYPE: &str = "\"type\":\"assistant\"";
const ASSISTANT: &str = "assistant";
const DETAIL_FIELDS: &[&str] =
    &["file_path", "notebook_path", "command", "pattern", "description", "query", "url", "prompt", "skill", "path"];
const COMMAND_FIELD: &str = "command";
const OLD_FIELD: &str = "old_string";
const NEW_FIELD: &str = "new_string";
const CONTENT_FIELD: &str = "content";
const EDITS_FIELD: &str = "edits";
const TODOS_FIELD: &str = "todos";
const TODO_DONE: &str = "completed";
const TODO_ACTIVE: &str = "in_progress";
const DELEGATES: &[&str] = &["Agent", "Task"];
pub const HANDBACK_TOOL: &str = "SubagentHandback";
pub const HANDBACK_FIELD: &str = "message";
const INTERRUPTED: &str = "[Request interrupted by user";
const PASTE_MARKS: [&str; 2] = ["<pasted_content id=", "</pasted_content id="];
const STEP_TYPE: &str = "\"tool_use\"";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ChatItem {
    User {
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        at: Option<u64>,
    },
    Text {
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        at: Option<u64>,
    },
    Step {
        id: String,
        tool: String,
        detail: String,
        body: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        at: Option<u64>,
    },
    Result {
        id: String,
        failed: bool,
        summary: String,
        body: Vec<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        patch: Vec<PatchLine>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        at: Option<u64>,
    },
}

impl ChatItem {
    fn stamped(mut self, when: Option<u64>) -> Self {
        match &mut self {
            ChatItem::User { at, .. }
            | ChatItem::Text { at, .. }
            | ChatItem::Step { at, .. }
            | ChatItem::Result { at, .. } => *at = when,
        }
        self
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PatchLine {
    pub at: u32,
    pub text: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Log {
    Claude,
    ClaudeSubagent,
    Codex,
    CodexClassic,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatPage {
    pub items: Vec<ChatItem>,
    pub start: u64,
    pub next: u64,
    pub reset: bool,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Record {
    #[serde(rename = "type")]
    kind: String,
    is_meta: bool,
    is_sidechain: bool,
    is_compact_summary: bool,
    message: Option<Message>,
    tool_use_result: Value,
    timestamp: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Message {
    content: Value,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Block {
    #[serde(rename = "type")]
    kind: String,
    id: Option<String>,
    name: Option<String>,
    input: Value,
    text: Option<String>,
    tool_use_id: Option<String>,
    content: Value,
    is_error: Option<bool>,
}

pub fn claude_transcript(claude_home: &Path, cwd: &Path, session_id: &str) -> Option<PathBuf> {
    if !is_safe_session_id(session_id) {
        return None;
    }
    let projects = claude_home.join(PROJECTS_DIR);
    let name = format!("{session_id}{TRANSCRIPT_SUFFIX}");
    let direct = projects.join(claude_project_slug(cwd)).join(&name);
    if direct.is_file() {
        return Some(direct);
    }
    fs::read_dir(&projects).ok()?.flatten().map(|entry| entry.path().join(&name)).find(|path| path.is_file())
}

struct Kept {
    items: Vec<ChatItem>,
    start: usize,
    end: usize,
}

fn lines_with_ends(text: &[u8]) -> Vec<(usize, usize)> {
    let mut lines = Vec::new();
    let mut from = 0;
    while from < text.len() {
        let end = text[from..].iter().position(|byte| *byte == b'\n').map_or(text.len(), |at| from + at + 1);
        lines.push((from, end));
        from = end;
    }
    lines
}

type Taken = (usize, usize, Vec<ChatItem>);

fn keep<'a>(log: Log, text: &[u8], lines: impl Iterator<Item = &'a (usize, usize)>) -> (Vec<Taken>, bool) {
    let mut budget = PAGE_MAX_BYTES;
    let mut room = MAX_ITEMS;
    let mut kept: Vec<Taken> = Vec::new();
    for (from, end) in lines {
        let items = log.items(String::from_utf8_lossy(&text[*from..*end]).trim_end());
        if items.is_empty() {
            continue;
        }
        let weighs: usize = items.iter().map(weight).sum();
        if !kept.is_empty() && (items.len() > room || weighs > budget) {
            return (kept, true);
        }
        room = room.saturating_sub(items.len());
        budget = budget.saturating_sub(weighs);
        kept.push((*from, *end, items));
    }
    (kept, false)
}

fn keep_last(log: Log, text: &[u8]) -> Kept {
    let (mut kept, cut) = keep(log, text, lines_with_ends(text).iter().rev());
    kept.reverse();
    let start = kept.first().filter(|_| cut).map_or(0, |(from, _, _)| *from);
    Kept { start, end: text.len(), items: kept.into_iter().flat_map(|(_, _, items)| items).collect() }
}

fn keep_first(log: Log, text: &[u8]) -> Kept {
    let (kept, cut) = keep(log, text, lines_with_ends(text).iter());
    let end = kept.last().filter(|_| cut).map_or(text.len(), |(_, end, _)| *end);
    Kept { start: 0, end, items: kept.into_iter().flat_map(|(_, _, items)| items).collect() }
}

pub fn read(path: &Path, log: Log, from: u64) -> ChatPage {
    let Ok(len) = fs::metadata(path).map(|meta| meta.len()) else { return ChatPage::default() };
    let rewound = from > len;
    let wanted = if rewound { 0 } else { from };
    let first = wanted == 0;
    let limit = if first { FIRST_WINDOW_BYTES } else { WINDOW_BYTES };
    let start = if first { len.saturating_sub(limit) } else { wanted };
    let unread = ChatPage { start: wanted, next: wanted, ..ChatPage::default() };
    let Some(bytes) = window(path, start, limit) else { return unread };
    let skipped = if first && start > 0 {
        bytes.iter().position(|byte| *byte == b'\n').map_or(bytes.len(), |at| at + 1)
    } else {
        0
    };
    let ended = bytes.iter().rposition(|byte| *byte == b'\n').map(|at| at + 1).filter(|end| *end >= skipped);
    let complete = match ended {
        Some(end) => end,
        None if bytes.len() as u64 == limit => bytes.len(),
        None => skipped,
    };
    let skipped = skipped.min(complete);
    let text = &bytes[skipped..complete];
    let kept = if first { keep_last(log, text) } else { keep_first(log, text) };
    let offset = |at: usize| start + (skipped + at) as u64;
    ChatPage { start: offset(kept.start), next: offset(kept.end), items: kept.items, reset: rewound || first }
}

pub fn read_before(path: &Path, log: Log, before: u64) -> ChatPage {
    let Ok(len) = fs::metadata(path).map(|meta| meta.len()) else { return ChatPage::default() };
    let next = before.min(len);
    let mut end = next;
    for _ in 0..MAX_EARLIER_WINDOWS {
        if end == 0 {
            break;
        }
        let start = end.saturating_sub(WINDOW_BYTES);
        let Some(bytes) = window(path, start, end - start) else { break };
        let skipped =
            if start == 0 { 0 } else { bytes.iter().position(|byte| *byte == b'\n').map_or(bytes.len(), |at| at + 1) };
        let kept = keep_last(log, &bytes[skipped..]);
        if !kept.items.is_empty() {
            return ChatPage { items: kept.items, start: start + (skipped + kept.start) as u64, next, reset: false };
        }
        end = if skipped > 0 && skipped < bytes.len() { start + skipped as u64 } else { start };
    }
    ChatPage { items: Vec::new(), start: end, next, reset: false }
}

pub fn read_claude(path: &Path, from: u64) -> ChatPage {
    read(path, Log::Claude, from)
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct PendingCall {
    pub tool: String,
    pub detail: String,
    pub body: Vec<String>,
    pub input: Value,
}

pub fn pending_calls(path: &Path) -> Vec<PendingCall> {
    let len = fs::metadata(path).map_or(0, |meta| meta.len());
    let Some(bytes) = window(path, len.saturating_sub(WINDOW_BYTES), WINDOW_BYTES) else { return Vec::new() };
    let text = String::from_utf8_lossy(&bytes);
    let mut open: Vec<(String, PendingCall)> = Vec::new();
    for line in text.lines().filter(|line| spoken(line)) {
        let Ok(record) = serde_json::from_str::<Record>(line) else { continue };
        let Some(Message { content }) = record.message.filter(|_| !record.is_sidechain) else { continue };
        let Value::Array(blocks) = content else {
            open.clear();
            continue;
        };
        for block in blocks.into_iter().filter_map(|block| serde_json::from_value::<Block>(block).ok()) {
            match (block.kind.as_str(), block.id, block.name, block.tool_use_id) {
                ("tool_use", Some(id), Some(tool), _) => {
                    let (detail, body) = (detail(&block.input), step_body(&block.input));
                    open.push((id, PendingCall { tool, detail, body, input: block.input }));
                }
                ("tool_result", _, _, Some(id)) => open.retain(|(known, _)| *known != id),
                _ => {}
            }
        }
    }
    open.into_iter().map(|(_, call)| call).filter(|call| !DELEGATES.contains(&call.tool.as_str())).collect()
}

pub fn count_steps(path: &Path, log: Log, from: u64) -> (u64, usize) {
    let counted = File::open(path).and_then(|mut file| file.seek(SeekFrom::Start(from)).map(|_| file));
    let Ok(file) = counted else { return (from, 0) };
    let mut reader = BufReader::new(file);
    let (mut at, mut steps) = (from, 0);
    let mut line = Vec::new();
    loop {
        line.clear();
        match reader.read_until(b'\n', &mut line) {
            Ok(read) if read > 0 && line.last() == Some(&b'\n') => {
                at += read as u64;
                steps += log.steps(&String::from_utf8_lossy(&line));
            }
            _ => return (at, steps),
        }
    }
}

impl Log {
    pub fn of_codex(path: &Path) -> Self {
        if codex::is_paginated(path) { Log::Codex } else { Log::CodexClassic }
    }

    fn items(self, line: &str) -> Vec<ChatItem> {
        match self {
            Log::Claude | Log::ClaudeSubagent if !spoken(line) => Vec::new(),
            Log::Claude => items_of(line, false),
            Log::ClaudeSubagent => items_of(line, true),
            Log::Codex => codex::items(line),
            Log::CodexClassic => codex::classic_items(line),
        }
    }

    fn steps(self, line: &str) -> usize {
        let holds_steps = match self {
            Log::Claude | Log::ClaudeSubagent => line.contains(STEP_TYPE),
            Log::Codex | Log::CodexClassic => codex::holds_steps(line),
        };
        if !holds_steps {
            return 0;
        }
        self.items(line).iter().filter(|item| matches!(item, ChatItem::Step { .. })).count()
    }
}

fn full_texts(line: &str) -> Vec<String> {
    let Ok(record) = serde_json::from_str::<Record>(line) else { return Vec::new() };
    if record.is_meta || record.is_sidechain || record.is_compact_summary || record.kind != ASSISTANT {
        return Vec::new();
    }
    let Some(Message { content: Value::Array(blocks) }) = record.message else { return Vec::new() };
    blocks
        .into_iter()
        .filter_map(|block| serde_json::from_value::<Block>(block).ok())
        .filter(|block| block.kind == "text")
        .filter_map(|block| block.text)
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty())
        .collect()
}

pub fn is_interruption(text: &str) -> bool {
    text.starts_with(INTERRUPTED)
}

pub fn unpasted(text: &str) -> Cow<'_, str> {
    if !PASTE_MARKS.iter().any(|mark| text.contains(mark)) {
        return Cow::Borrowed(text.trim());
    }
    let marks = |line: &str| line.ends_with('>') && PASTE_MARKS.iter().any(|mark| line.starts_with(mark));
    let kept: Vec<&str> = text.lines().filter(|line| !marks(line.trim())).collect();
    Cow::Owned(kept.join("\n").trim().to_string())
}

pub fn is_wrapped(text: &str) -> bool {
    let Some(rest) = text.strip_prefix('<') else { return false };
    let name_len =
        rest.find(|char: char| !(char.is_ascii_lowercase() || char.is_ascii_digit() || matches!(char, '-' | '_')));
    let (name, after) = rest.split_at(name_len.unwrap_or(rest.len()));
    name.starts_with(|char: char| char.is_ascii_lowercase())
        && name.contains(['-', '_'])
        && (after.starts_with('>') || after.starts_with(char::is_whitespace))
}

pub fn spoken_texts(line: &str) -> Vec<String> {
    if line.contains(ASSISTANT_TYPE) {
        return full_texts(line);
    }
    if !line.contains(USER_TYPE) {
        return Vec::new();
    }
    let Ok(record) = serde_json::from_str::<Record>(line) else { return Vec::new() };
    if record.is_meta || record.is_sidechain || record.is_compact_summary || record.kind != USER {
        return Vec::new();
    }
    let texts = match record.message.map(|message| message.content) {
        Some(Value::String(text)) => vec![text],
        Some(Value::Array(blocks)) => blocks
            .into_iter()
            .filter_map(|block| serde_json::from_value::<Block>(block).ok())
            .filter(|block| block.kind == "text")
            .filter_map(|block| block.text)
            .collect(),
        _ => Vec::new(),
    };
    texts
        .into_iter()
        .map(|text| unpasted(&text).into_owned())
        .filter(|text| !text.is_empty() && !is_wrapped(text))
        .collect()
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct LastTurn {
    pub asked: String,
    pub said: String,
}

fn asked_in(line: &str) -> Option<String> {
    if !line.contains(USER_TYPE) {
        return None;
    }
    items_of(line, false).into_iter().rev().find_map(|item| match item {
        ChatItem::User { text, .. } => Some(text),
        ChatItem::Text { .. } | ChatItem::Step { .. } | ChatItem::Result { .. } => None,
    })
}

pub fn last_turn(path: &Path, max_chars: usize) -> LastTurn {
    let Ok(len) = fs::metadata(path).map(|meta| meta.len()) else { return LastTurn::default() };
    let Some(bytes) = window(path, len.saturating_sub(WINDOW_BYTES), WINDOW_BYTES) else { return LastTurn::default() };
    let text = String::from_utf8_lossy(&bytes);
    let mut asked = String::new();
    let mut said: Vec<String> = Vec::new();
    for line in text.lines().filter(|line| spoken(line)) {
        match asked_in(line) {
            Some(text) => {
                asked = text;
                said.clear();
            }
            None => said.extend(full_texts(line)),
        }
    }
    let whole = said.join("\n\n");
    let skipped = whole.chars().count().saturating_sub(max_chars);
    LastTurn { asked, said: whole.chars().skip(skipped).collect() }
}

fn weight(item: &ChatItem) -> usize {
    let lines = |body: &[String]| body.iter().map(String::len).sum::<usize>();
    match item {
        ChatItem::User { text, .. } | ChatItem::Text { text, .. } => text.len(),
        ChatItem::Step { id, tool, detail, body, .. } => id.len() + tool.len() + detail.len() + lines(body),
        ChatItem::Result { id, summary, body, patch, .. } => {
            id.len() + summary.len() + lines(body) + patch.iter().map(|line| line.text.len()).sum::<usize>()
        }
    }
}

fn spoken(line: &str) -> bool {
    line.contains(USER_TYPE) || line.contains(ASSISTANT_TYPE)
}

fn window(path: &Path, start: u64, limit: u64) -> Option<Vec<u8>> {
    let mut file = File::open(path).ok()?;
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut bytes = Vec::new();
    file.take(limit).read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

fn items_of(line: &str, sidechain: bool) -> Vec<ChatItem> {
    let Ok(record) = serde_json::from_str::<Record>(line) else { return Vec::new() };
    if record.is_meta || (record.is_sidechain && !sidechain) || record.is_compact_summary {
        return Vec::new();
    }
    let patch = patch_of(&record.tool_use_result);
    let when = record.timestamp.as_deref().and_then(rfc3339_to_ms);
    let Some(message) = record.message else { return Vec::new() };
    let items: Vec<ChatItem> = match (record.kind.as_str(), message.content) {
        (USER, Value::String(text)) => said(&text).into_iter().collect(),
        (USER, Value::Array(blocks)) => blocks.into_iter().filter_map(|block| user_item(block, &patch)).collect(),
        (ASSISTANT, Value::Array(blocks)) => blocks.into_iter().filter_map(assistant_item).collect(),
        _ => Vec::new(),
    };
    items.into_iter().map(|item| item.stamped(when)).collect()
}

fn said(text: &str) -> Option<ChatItem> {
    let text = unpasted(text);
    (!text.is_empty() && !is_wrapped(&text)).then(|| ChatItem::User { text: clip(&text, TEXT_MAX_CHARS), at: None })
}

fn patch_of(result: &Value) -> Vec<PatchLine> {
    let Some(hunks) = result.get("structuredPatch").and_then(Value::as_array) else { return Vec::new() };
    hunks
        .iter()
        .flat_map(|hunk| {
            let start = |field: &str| hunk.get(field).and_then(Value::as_u64).and_then(|at| u32::try_from(at).ok());
            let lines = hunk.get("lines").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str);
            numbered(start("oldStart").unwrap_or(1), start("newStart").unwrap_or(1), lines)
        })
        .take(BODY_MAX_LINES)
        .collect()
}

fn numbered<'a>(old: u32, new: u32, lines: impl Iterator<Item = &'a str>) -> Vec<PatchLine> {
    let (mut old, mut new) = (old, new);
    let mut patch = Vec::new();
    for line in lines.filter(|line| !line.starts_with('\\')).take(BODY_MAX_LINES) {
        let at = if line.starts_with('-') { old } else { new };
        if !line.starts_with('+') {
            old = old.saturating_add(1);
        }
        if !line.starts_with('-') {
            new = new.saturating_add(1);
        }
        patch.push(PatchLine { at, text: clip(line.trim_end(), LINE_MAX_CHARS) });
    }
    patch
}

fn result(id: String, failed: bool, lines: &[String], patch: Vec<PatchLine>) -> ChatItem {
    ChatItem::Result {
        id,
        failed,
        summary: lines
            .iter()
            .find(|line| !line.trim().is_empty())
            .map(|line| clip(line.trim(), DETAIL_MAX_CHARS))
            .unwrap_or_default(),
        body: body(lines.iter().map(String::as_str)),
        patch,
        at: None,
    }
}

fn user_item(value: Value, patch: &[PatchLine]) -> Option<ChatItem> {
    let block: Block = serde_json::from_value(value).ok()?;
    match block.kind.as_str() {
        "text" => said(&block.text?),
        "tool_result" => Some(result(
            block.tool_use_id?,
            block.is_error.unwrap_or(false),
            &result_lines(&block.content),
            patch.to_vec(),
        )),
        _ => None,
    }
}

fn assistant_item(value: Value) -> Option<ChatItem> {
    let block: Block = serde_json::from_value(value).ok()?;
    match block.kind.as_str() {
        "text" => {
            let text = block.text?;
            let text = text.trim();
            (!text.is_empty()).then(|| ChatItem::Text { text: clip(text, TEXT_MAX_CHARS), at: None })
        }
        "tool_use" if block.name.as_deref() == Some(HANDBACK_TOOL) => {
            let text = block.input.get(HANDBACK_FIELD).and_then(Value::as_str)?.trim();
            (!text.is_empty()).then(|| ChatItem::Text { text: clip(text, TEXT_MAX_CHARS), at: None })
        }
        "tool_use" => Some(ChatItem::Step {
            id: block.id?,
            tool: block.name?,
            detail: detail(&block.input),
            body: step_body(&block.input),
            at: None,
        }),
        _ => None,
    }
}

fn clip(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let mut cut: String = text.chars().take(max.saturating_sub(1)).collect();
    cut.push('…');
    cut
}

fn body<'a>(lines: impl Iterator<Item = &'a str>) -> Vec<String> {
    lines.take(BODY_MAX_LINES).map(|line| clip(line.trim_end(), LINE_MAX_CHARS)).collect()
}

fn detail(input: &Value) -> String {
    DETAIL_FIELDS
        .iter()
        .find_map(|field| input.get(*field).and_then(Value::as_str))
        .map(|text| clip(text.lines().next().unwrap_or_default().trim(), DETAIL_MAX_CHARS))
        .unwrap_or_default()
}

fn marked(mark: char, text: &str) -> impl Iterator<Item = String> + '_ {
    text.lines().map(move |line| format!("{mark} {line}"))
}

fn change(old: Option<&str>, new: Option<&str>) -> Vec<String> {
    marked('-', old.unwrap_or_default()).chain(marked('+', new.unwrap_or_default())).collect()
}

fn step_body(input: &Value) -> Vec<String> {
    let text = |field: &str| input.get(field).and_then(Value::as_str);
    let lines: Vec<String> = if let Some(edits) = input.get(EDITS_FIELD).and_then(Value::as_array) {
        edits
            .iter()
            .flat_map(|edit| {
                change(edit.get(OLD_FIELD).and_then(Value::as_str), edit.get(NEW_FIELD).and_then(Value::as_str))
            })
            .collect()
    } else if text(OLD_FIELD).is_some() || text(NEW_FIELD).is_some() {
        change(text(OLD_FIELD), text(NEW_FIELD))
    } else if let Some(todos) = input.get(TODOS_FIELD).and_then(Value::as_array) {
        todos.iter().filter_map(todo_line).collect()
    } else if let Some(command) = text(COMMAND_FIELD) {
        command.lines().map(str::to_string).collect()
    } else if let Some(content) = text(CONTENT_FIELD) {
        marked('+', content).collect()
    } else {
        Vec::new()
    };
    body(lines.iter().map(String::as_str))
}

fn todo_line(todo: &Value) -> Option<String> {
    let content = todo.get(CONTENT_FIELD).and_then(Value::as_str)?;
    let mark = match todo.get("status").and_then(Value::as_str) {
        Some(TODO_DONE) => '✓',
        Some(TODO_ACTIVE) => '›',
        _ => '·',
    };
    Some(format!("{mark} {content}"))
}

fn result_lines(content: &Value) -> Vec<String> {
    let text = match content {
        Value::String(text) => text.clone(),
        Value::Array(parts) => {
            parts.iter().filter_map(|part| part.get("text").and_then(Value::as_str)).collect::<Vec<_>>().join("\n")
        }
        _ => String::new(),
    };
    text.lines().map(str::to_string).collect()
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;

    const SESSION: &str = "0f6f1d4e-8a55-4b0c-9d53-2f0c6f7a9b11";

    fn temp_dir(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("orkai-chat-{tag}-{}-{}", std::process::id(), crate::util::now_ms()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn line(value: serde_json::Value) -> String {
        format!("{value}\n")
    }

    fn user(text: &str) -> String {
        line(serde_json::json!({ "type": "user", "message": { "role": "user", "content": text } }))
    }

    fn says(text: &str) -> String {
        line(serde_json::json!({ "type": "assistant", "message": { "content": [{ "type": "text", "text": text }] } }))
    }

    fn uses(id: &str, name: &str, input: serde_json::Value) -> String {
        line(
            serde_json::json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": id, "name": name, "input": input }] } }),
        )
    }

    fn returns(id: &str, content: serde_json::Value, failed: bool) -> String {
        line(
            serde_json::json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": id, "content": content, "is_error": failed }] } }),
        )
    }

    fn transcript(dir: &Path, text: &str) -> PathBuf {
        let path = dir.join(format!("{SESSION}.jsonl"));
        fs::write(&path, text).unwrap();
        path
    }

    #[test]
    fn a_conversation_reads_as_what_was_asked_what_was_said_and_each_step_with_its_result() {
        let dir = temp_dir("case1");
        let text = [
            user("Fix the flaky holder e2e test on mac"),
            uses("t1", "Read", serde_json::json!({ "file_path": "tests/holder_e2e.rs" })),
            returns("t1", serde_json::json!([{ "type": "text", "text": "\n  1 use std::fs;\n  2 fn main() {}" }]), false),
            says("The test reads the runtime file before the holder writes it."),
            uses("t2", "Edit", serde_json::json!({ "file_path": "tests/holder_e2e.rs", "old_string": "sleep(500);\nread()", "new_string": "wait_for(&path)" })),
            returns("t2", serde_json::json!("The file has been updated"), false),
            uses("t3", "Bash", serde_json::json!({ "command": "cargo test --test holder_e2e", "description": "Run the test" })),
            returns("t3", serde_json::json!("error: test failed"), true),
        ]
        .concat();
        let page = read_claude(&transcript(&dir, &text), 0);
        assert_eq!(
            page.items,
            vec![
                ChatItem::User { at: None, text: "Fix the flaky holder e2e test on mac".into() },
                ChatItem::Step {
                    at: None,
                    id: "t1".into(),
                    tool: "Read".into(),
                    detail: "tests/holder_e2e.rs".into(),
                    body: vec![]
                },
                ChatItem::Result {
                    at: None,
                    id: "t1".into(),
                    failed: false,
                    summary: "1 use std::fs;".into(),
                    body: vec!["".into(), "  1 use std::fs;".into(), "  2 fn main() {}".into()],
                    patch: vec![],
                },
                ChatItem::Text {
                    at: None,
                    text: "The test reads the runtime file before the holder writes it.".into()
                },
                ChatItem::Step {
                    at: None,
                    id: "t2".into(),
                    tool: "Edit".into(),
                    detail: "tests/holder_e2e.rs".into(),
                    body: vec!["- sleep(500);".into(), "- read()".into(), "+ wait_for(&path)".into()],
                },
                ChatItem::Result {
                    at: None,
                    id: "t2".into(),
                    failed: false,
                    summary: "The file has been updated".into(),
                    body: vec!["The file has been updated".into()],
                    patch: vec![],
                },
                ChatItem::Step {
                    at: None,
                    id: "t3".into(),
                    tool: "Bash".into(),
                    detail: "cargo test --test holder_e2e".into(),
                    body: vec!["cargo test --test holder_e2e".into()]
                },
                ChatItem::Result {
                    at: None,
                    id: "t3".into(),
                    failed: true,
                    summary: "error: test failed".into(),
                    body: vec!["error: test failed".into()],
                    patch: vec![],
                },
            ]
        );
        assert_eq!(page.next, text.len() as u64);
        assert!(page.reset, "the first page replaces whatever the phone had");
    }

    #[test]
    fn the_last_turn_is_what_the_agent_was_asked_and_everything_it_said_since_keeping_its_end() {
        let dir = temp_dir("reply");
        let long = format!("{}\nWhich one do I deploy?", "z".repeat(TEXT_MAX_CHARS * 2));
        let text = [
            user("fix the login"),
            says("An older answer."),
            user("now ship it"),
            says("  I checked the pipeline.  "),
            uses("t1", "Bash", serde_json::json!({ "command": "git status" })),
            returns("t1", serde_json::json!("clean"), false),
            line(serde_json::json!({ "type": "assistant", "isSidechain": true, "message": { "content": [{ "type": "text", "text": "from a subagent" }] } })),
            says(&long),
        ]
        .concat();
        let path = transcript(&dir, &text);
        let whole = last_turn(&path, usize::MAX);
        assert_eq!(whole.asked, "now ship it", "not the task it started with");
        assert!(whole.said.starts_with("I checked the pipeline.\n\nzzz"), "a tool result is not a new question");
        assert!(!whole.said.contains("An older answer") && !whole.said.contains("from a subagent"));
        assert!(whole.said.ends_with("Which one do I deploy?"), "a long message is not cut where it asks");
        assert_eq!(last_turn(&path, 22).said, "Which one do I deploy?");
        fs::write(&path, [user("hello")].concat()).unwrap();
        let unanswered = last_turn(&path, 100);
        assert_eq!((unanswered.asked.as_str(), unanswered.said.as_str()), ("hello", ""), "nothing was said yet");
        assert_eq!(last_turn(&dir.join("missing.jsonl"), 100), LastTurn::default());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn what_the_person_never_typed_and_what_a_subagent_said_stay_out() {
        let dir = temp_dir("case2");
        let text = [
            line(serde_json::json!({ "type": "user", "isMeta": true, "message": { "content": "Caveat: the messages below were generated" } })),
            user("<command-name>/clear</command-name>"),
            user("<system-reminder>context</system-reminder>"),
            line(serde_json::json!({ "type": "user", "isCompactSummary": true, "message": { "content": "This session is being continued" } })),
            line(serde_json::json!({ "type": "assistant", "isSidechain": true, "message": { "content": [{ "type": "text", "text": "from a subagent" }] } })),
            line(serde_json::json!({ "type": "assistant", "message": { "content": [{ "type": "thinking", "thinking": "private" }] } })),
            line(serde_json::json!({ "type": "ai-title", "aiTitle": "a title" })),
            "not json at all\n".to_string(),
            says("   "),
            user("really typed"),
        ]
        .concat();
        let page = read_claude(&transcript(&dir, &text), 0);
        assert_eq!(page.items, vec![ChatItem::User { at: None, text: "really typed".into() }]);
    }

    #[test]
    fn a_message_of_many_lines_is_shown_without_the_marks_of_a_paste() {
        let line = |text: &str| {
            serde_json::json!({ "type": "user", "message": { "role": "user", "content": text } }).to_string()
        };
        let pasted = line("\n\n<pasted_content id=\"c468\">\nFix it\n\n- one\n</pasted_content id=\"c468\">\n");
        assert_eq!(Log::Claude.items(&pasted), [ChatItem::User { text: "Fix it\n\n- one".into(), at: None }]);
        assert_eq!(spoken_texts(&pasted), ["Fix it\n\n- one"]);
        assert!(Log::Claude.items(&line("<command-name>/clear</command-name>")).is_empty());
    }

    #[test]
    fn the_next_page_starts_where_the_last_complete_line_ended() {
        let dir = temp_dir("case3");
        let first = user("one");
        let path = transcript(&dir, &format!("{first}{}", &says("half a li")[..20]));
        let page = read_claude(&path, 0);
        assert_eq!(page.items, vec![ChatItem::User { at: None, text: "one".into() }]);
        assert_eq!(page.next, first.len() as u64, "a line still being written waits for the next read");

        fs::write(&path, format!("{first}{}{}", says("two"), user("three"))).unwrap();
        let more = read_claude(&path, page.next);
        assert_eq!(
            more.items,
            vec![ChatItem::Text { at: None, text: "two".into() }, ChatItem::User { at: None, text: "three".into() }]
        );
        assert!(!more.reset);

        let same = read_claude(&path, more.next);
        assert_eq!((same.items.len(), same.next, same.reset), (0, more.next, false));

        fs::write(&path, user("a new file")).unwrap();
        let again = read_claude(&path, more.next);
        assert!(again.reset, "a transcript that shrank is read again from its start");
        assert_eq!(again.items, vec![ChatItem::User { at: None, text: "a new file".into() }]);
    }

    #[test]
    fn a_long_conversation_sends_only_its_end_and_never_a_line_cut_in_half() {
        let dir = temp_dir("case4");
        let path = &dir.join(format!("{SESSION}.jsonl"));
        let mut file = File::create(path).unwrap();
        let filler = "x".repeat(900);
        let lines = 2_000;
        for index in 0..lines {
            file.write_all(says(&format!("message {index} {filler}")).as_bytes()).unwrap();
        }
        drop(file);
        let page = read_claude(path, 0);
        assert!(page.items.len() <= MAX_ITEMS);
        assert!(
            page.items.iter().map(weight).sum::<usize>() <= PAGE_MAX_BYTES,
            "a page never outgrows what a phone should receive at once"
        );
        assert_eq!(page.next, fs::metadata(path).unwrap().len());
        let ChatItem::Text { text, .. } = page.items.last().unwrap() else { panic!("a text ends it") };
        assert!(text.starts_with(&format!("message {} ", lines - 1)));
        assert!(
            page.items.iter().all(|item| matches!(item, ChatItem::Text { text, .. } if text.starts_with("message ")))
        );
    }

    #[test]
    fn earlier_pages_walk_back_to_the_first_message_without_gaps_or_repeats() {
        let dir = temp_dir("earlier");
        let filler = "x".repeat(900);
        let text: String = (0..1_500).map(|index| says(&format!("message {index} {filler}"))).collect();
        let path = &transcript(&dir, &text);
        let number = |item: &ChatItem| match item {
            ChatItem::Text { text, .. } => text.split(' ').nth(1).unwrap().parse::<usize>().unwrap(),
            _ => panic!("a text"),
        };
        let last = read_claude(path, 0);
        let (mut start, mut seen) = (last.start, last.items.iter().map(number).collect::<Vec<_>>());
        let mut pages = 0;
        while start > 0 {
            let page = read_before(path, Log::Claude, start);
            assert!(page.items.len() <= MAX_ITEMS && page.start < start);
            seen.splice(0..0, page.items.iter().map(number));
            start = page.start;
            pages += 1;
            assert!(pages < 100);
        }
        assert_eq!(seen, (0..1_500).collect::<Vec<_>>());
        assert_eq!(read_before(path, Log::Claude, 0), ChatPage::default());
    }

    #[test]
    fn a_page_that_does_not_fit_continues_where_it_stopped() {
        let dir = temp_dir("forward");
        let filler = "x".repeat(900);
        let first = says("first");
        let more: String = (0..600).map(|index| says(&format!("message {index} {filler}"))).collect();
        let path = &transcript(&dir, &format!("{first}{more}"));
        let len = fs::metadata(path).unwrap().len();
        let (mut from, mut count) = (first.len() as u64, 0);
        while from < len {
            let page = read_claude(path, from);
            assert!(page.next > from && !page.reset);
            count += page.items.len();
            from = page.next;
        }
        assert_eq!(count, 600);
    }

    #[test]
    fn an_edit_carries_its_line_numbers_and_every_item_the_time_it_happened() {
        let dir = temp_dir("patch");
        let edited = line(serde_json::json!({
            "type": "user", "timestamp": "2026-01-02T03:04:05.000Z",
            "message": { "content": [{ "type": "tool_result", "tool_use_id": "t1", "content": "ok" }] },
            "toolUseResult": { "structuredPatch": [{ "oldStart": 7, "newStart": 7, "lines": [" a", "-b", "+c", "+d"] }] },
        }));
        let page = read_claude(&transcript(&dir, &edited), 0);
        let ChatItem::Result { patch, at, .. } = &page.items[0] else { panic!("a result") };
        assert_eq!(patch.iter().map(|line| line.at).collect::<Vec<_>>(), [7, 8, 8, 9]);
        assert_eq!(*at, rfc3339_to_ms("2026-01-02T03:04:05.000Z"));
    }

    #[test]
    fn only_calls_without_a_result_are_pending_and_a_new_request_closes_them() {
        let dir = temp_dir("pending");
        let ran = [
            uses("t1", "Bash", serde_json::json!({ "command": "ls" })),
            returns("t1", serde_json::json!("ok"), false),
            uses("t2", "Agent", serde_json::json!({ "description": "x" })),
            uses("t3", "Edit", serde_json::json!({ "file_path": "a.rs", "old_string": "a", "new_string": "b" })),
        ]
        .concat();
        let pending = pending_calls(&transcript(&dir, &ran));
        assert_eq!(pending.iter().map(|call| call.tool.as_str()).collect::<Vec<_>>(), ["Edit"]);
        assert_eq!(pending[0].body, ["- a", "+ b"]);
        assert!(pending_calls(&transcript(&dir, &format!("{ran}{}", user("never mind")))).is_empty());
        assert!(pending_calls(&dir.join("missing.jsonl")).is_empty());
    }

    #[test]
    fn long_texts_long_outputs_and_long_lines_are_cut_before_they_travel() {
        let dir = temp_dir("case5");
        let output = (0..500).map(|index| format!("line {index} {}", "y".repeat(400))).collect::<Vec<_>>().join("\n");
        let text = [
            says(&"z".repeat(TEXT_MAX_CHARS * 2)),
            uses("t1", "Bash", serde_json::json!({ "command": "ls" })),
            returns("t1", serde_json::json!(output), false),
        ]
        .concat();
        let page = read_claude(&transcript(&dir, &text), 0);
        let ChatItem::Text { text, .. } = &page.items[0] else { panic!("a text") };
        assert_eq!(text.chars().count(), TEXT_MAX_CHARS);
        assert!(text.ends_with('…'));
        let ChatItem::Result { body, summary, .. } = &page.items[2] else { panic!("a result") };
        assert_eq!(body.len(), BODY_MAX_LINES);
        assert!(body.iter().all(|line| line.chars().count() <= LINE_MAX_CHARS));
        assert!(summary.chars().count() <= DETAIL_MAX_CHARS);
    }

    #[test]
    fn a_plan_reads_as_a_checklist_and_a_new_file_as_added_lines() {
        let dir = temp_dir("case6");
        let todos = serde_json::json!({ "todos": [
            { "content": "Read the test", "status": "completed" },
            { "content": "Fix it", "status": "in_progress" },
            { "content": "Run it", "status": "pending" },
        ] });
        let text = [
            uses("t1", "TodoWrite", todos),
            uses("t2", "Write", serde_json::json!({ "file_path": "notes.md", "content": "one\ntwo" })),
        ]
        .concat();
        let page = read_claude(&transcript(&dir, &text), 0);
        assert_eq!(
            page.items,
            vec![
                ChatItem::Step {
                    at: None,
                    id: "t1".into(),
                    tool: "TodoWrite".into(),
                    detail: String::new(),
                    body: vec!["✓ Read the test".into(), "› Fix it".into(), "· Run it".into()]
                },
                ChatItem::Step {
                    at: None,
                    id: "t2".into(),
                    tool: "Write".into(),
                    detail: "notes.md".into(),
                    body: vec!["+ one".into(), "+ two".into()]
                },
            ]
        );
    }

    #[test]
    fn the_transcript_is_found_in_the_folder_of_the_project_or_in_any_other() {
        let home = temp_dir("case7");
        let cwd = Path::new("/work/octo");
        let own = &home.join("projects").join(claude_project_slug(cwd));
        fs::create_dir_all(own).unwrap();
        assert_eq!(claude_transcript(&home, cwd, SESSION), None);
        let elsewhere = &home.join("projects").join("-another-folder");
        fs::create_dir_all(elsewhere).unwrap();
        fs::write(elsewhere.join(format!("{SESSION}.jsonl")), "").unwrap();
        assert_eq!(claude_transcript(&home, cwd, SESSION), Some(elsewhere.join(format!("{SESSION}.jsonl"))));
        fs::write(own.join(format!("{SESSION}.jsonl")), "").unwrap();
        assert_eq!(claude_transcript(&home, cwd, SESSION), Some(own.join(format!("{SESSION}.jsonl"))));
        assert_eq!(claude_transcript(&home, cwd, "../../etc/passwd"), None, "an id is never a path");
    }

    #[test]
    fn a_line_bigger_than_a_whole_read_is_stepped_over_instead_of_stopping_the_conversation() {
        let dir = temp_dir("giant");
        let first = user("before");
        let giant =
            line(serde_json::json!({ "type": "api-request-blob", "blob": "x".repeat(WINDOW_BYTES as usize * 2) }));
        let path = transcript(&dir, &format!("{first}{giant}{}", says("after")));
        let mut from = first.len() as u64;
        let mut seen = Vec::new();
        for _ in 0..6 {
            let page = read_claude(&path, from);
            assert!(page.next >= from);
            from = page.next;
            seen.extend(page.items);
        }
        assert_eq!(from, fs::metadata(&path).unwrap().len());
        assert_eq!(seen, vec![ChatItem::Text { at: None, text: "after".into() }]);
    }

    #[test]
    fn the_spoken_texts_are_what_the_person_typed_and_what_the_agent_said_in_full() {
        let long = "w".repeat(TEXT_MAX_CHARS + 50);
        assert_eq!(spoken_texts(user("fix the stripe webhook").trim_end()), ["fix the stripe webhook"]);
        assert_eq!(spoken_texts(says(&long).trim_end()), [long]);
        let blocks = line(
            serde_json::json!({ "type": "user", "message": { "content": [{ "type": "text", "text": "  typed  " }, { "type": "tool_result", "tool_use_id": "t", "content": "noise" }] } }),
        );
        assert_eq!(spoken_texts(blocks.trim_end()), ["typed"]);
        let hidden = [
            user("<command-name>/clear</command-name>"),
            line(serde_json::json!({ "type": "user", "isMeta": true, "message": { "content": "meta" } })),
            line(
                serde_json::json!({ "type": "assistant", "isSidechain": true, "message": { "content": [{ "type": "text", "text": "side" }] } }),
            ),
            uses("t1", "Bash", serde_json::json!({ "command": "stripe listen" })),
            returns("t1", serde_json::json!("stripe output"), false),
            "not json\n".to_string(),
        ];
        for line in hidden {
            assert!(spoken_texts(line.trim_end()).is_empty(), "{line}");
        }
    }

    #[test]
    fn a_missing_transcript_is_an_empty_page() {
        assert_eq!(read_claude(Path::new("/nowhere/at/all.jsonl"), 12), ChatPage::default());
    }
}
