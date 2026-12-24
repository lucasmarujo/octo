use std::fs::File;
use std::io::{BufRead, BufReader, Read};
use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

use crate::util::rfc3339_to_ms;

use super::{
    BODY_MAX_LINES, ChatItem, DETAIL_MAX_CHARS, LINE_MAX_CHARS, PatchLine, TEXT_MAX_CHARS, body, clip, detail,
    is_wrapped, marked, numbered, result, result_lines,
};

const HEADER_MAX_BYTES: u64 = 1024 * 1024;
const PAGINATED: &str = "\"history_mode\":\"paginated\"";
const ITEM_COMPLETED: &str = "\"item_completed\"";
const RESPONSE_ITEM: &str = "\"response_item\"";
const CALL: &str = "_call\"";
const INSTRUCTIONS: &str = "# AGENTS.md";
const FAILED: &str = "failed";
const HUNK_MARK: &str = "@@";
pub const RUN_TOOL: &str = "Bash";
pub const EDIT_TOOL: &str = "Edit";
pub const WRITE_TOOL: &str = "Write";
pub const DELETE_TOOL: &str = "Delete";
pub const READ_TOOL: &str = "Read";
pub const SEARCH_TOOL: &str = "WebSearch";
pub const IMAGE_TOOL: &str = "ImageGen";
pub const AGENT_TOOL: &str = "Agent";

#[derive(Deserialize, Default)]
#[serde(default)]
struct Line {
    #[serde(rename = "type")]
    kind: String,
    payload: Payload,
    timestamp: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Payload {
    #[serde(rename = "type")]
    kind: String,
    item: Value,
    started_at_ms: Option<u64>,
    completed_at_ms: Option<u64>,
    role: Option<String>,
    content: Value,
    call_id: Option<String>,
    name: Option<String>,
    arguments: Option<String>,
    input: Option<String>,
    output: Value,
}

pub fn is_paginated(path: &Path) -> bool {
    let Ok(file) = File::open(path) else { return false };
    let mut header = Vec::new();
    let read = BufReader::new(file).take(HEADER_MAX_BYTES).read_until(b'\n', &mut header);
    read.is_ok() && String::from_utf8_lossy(&header).contains(PAGINATED)
}

pub fn holds_steps(line: &str) -> bool {
    line.contains(ITEM_COMPLETED) || (line.contains(RESPONSE_ITEM) && line.contains(CALL))
}

fn str_of<'a>(value: &'a Value, field: &str) -> &'a str {
    value.get(field).and_then(Value::as_str).unwrap_or_default()
}

fn spoken(content: &Value) -> String {
    let parts = content.as_array().into_iter().flatten().filter_map(|part| part.get("text").and_then(Value::as_str));
    parts.collect::<Vec<_>>().join("\n").trim().to_string()
}

fn asked(content: &Value) -> Vec<ChatItem> {
    let text = spoken(content);
    let typed = !text.is_empty() && !is_wrapped(&text) && !text.starts_with(INSTRUCTIONS);
    typed.then(|| ChatItem::User { text: clip(&text, TEXT_MAX_CHARS), at: None }).into_iter().collect()
}

fn said(content: &Value) -> Vec<ChatItem> {
    let text = spoken(content);
    (!text.is_empty()).then(|| ChatItem::Text { text: clip(&text, TEXT_MAX_CHARS), at: None }).into_iter().collect()
}

fn step(id: &str, tool: &str, about: &str, lines: Vec<String>) -> ChatItem {
    ChatItem::Step {
        id: id.to_string(),
        tool: tool.to_string(),
        detail: clip(about.lines().next().unwrap_or_default().trim(), DETAIL_MAX_CHARS),
        body: body(lines.iter().map(String::as_str)),
        at: None,
    }
}

pub fn items(line: &str) -> Vec<ChatItem> {
    if !line.contains(ITEM_COMPLETED) {
        return Vec::new();
    }
    let Ok(line) = serde_json::from_str::<Line>(line) else { return Vec::new() };
    let Payload { item, started_at_ms, completed_at_ms, .. } = &line.payload;
    let logged = line.timestamp.as_deref().and_then(rfc3339_to_ms);
    let (began, ended) = (started_at_ms.or(logged), completed_at_ms.or(logged));
    let when = |item: &ChatItem| if matches!(item, ChatItem::Step { .. }) { began } else { ended };
    read_item(item)
        .into_iter()
        .map(|item| {
            let at = when(&item);
            item.stamped(at)
        })
        .collect()
}

fn read_item(item: &Value) -> Vec<ChatItem> {
    let id = str_of(item, "id");
    match str_of(item, "type") {
        "UserMessage" => asked(&item["content"]),
        "AgentMessage" => said(&item["content"]),
        "CommandExecution" => ran(id, item),
        "FileChange" => changed(id, item),
        "McpToolCall" => {
            let tool = format!("mcp__{}__{}", str_of(item, "server"), str_of(item, "tool"));
            let lines = result_lines(&item["result"]["content"]);
            let failed = str_of(item, "status") == FAILED;
            vec![step(id, &tool, &detail(&item["arguments"]), Vec::new()), done(id, failed, &lines)]
        }
        "ImageView" => vec![step(id, READ_TOOL, str_of(item, "path"), Vec::new()), done(id, false, &[])],
        "Extension" => extension(id, item),
        "SubAgentActivity" => subagent(item),
        _ => Vec::new(),
    }
}

fn done(id: &str, failed: bool, lines: &[String]) -> ChatItem {
    result(id.to_string(), failed, lines, Vec::new())
}

fn ran(id: &str, item: &Value) -> Vec<ChatItem> {
    let command = match &item["command"] {
        Value::Array(parts) => parts.iter().filter_map(Value::as_str).next_back().unwrap_or_default(),
        Value::String(command) => command,
        _ => "",
    };
    let failed = str_of(item, "status") == FAILED || item["exit_code"].as_i64().is_some_and(|code| code != 0);
    let output: Vec<String> = str_of(item, "aggregated_output").lines().map(str::to_string).collect();
    vec![step(id, RUN_TOOL, command, command.lines().map(str::to_string).collect()), done(id, failed, &output)]
}

fn changed(id: &str, item: &Value) -> Vec<ChatItem> {
    let failed = str_of(item, "status") == FAILED;
    let Some(changes) = item["changes"].as_object() else { return Vec::new() };
    changes
        .iter()
        .enumerate()
        .flat_map(|(at, (path, change))| {
            let id = format!("{id}:{at}");
            let (tool, lines, patch) = match str_of(change, "type") {
                "add" => (WRITE_TOOL, marked('+', str_of(change, "content")).collect(), Vec::new()),
                "delete" => (DELETE_TOOL, marked('-', str_of(change, "content")).collect(), Vec::new()),
                _ => {
                    let patch = unified(str_of(change, "unified_diff"));
                    (
                        EDIT_TOOL,
                        patch.iter().filter(|line| !line.text.starts_with(' ')).map(changed_line).collect(),
                        patch,
                    )
                }
            };
            [step(&id, tool, path, lines), result(id.clone(), failed, &[], patch)]
        })
        .collect()
}

fn changed_line(line: &PatchLine) -> String {
    let (mark, text) = line.text.split_at(1);
    format!("{mark} {text}")
}

fn hunk_starts(header: &str) -> Option<(u32, u32)> {
    let mut ranges = header.trim_start_matches(HUNK_MARK).split_whitespace();
    let mut start = |mark: char| ranges.next()?.strip_prefix(mark)?.split(',').next()?.parse().ok();
    Some((start('-')?, start('+')?))
}

fn unified(diff: &str) -> Vec<PatchLine> {
    let mut patch = Vec::new();
    let mut hunk: Vec<&str> = Vec::new();
    let mut starts = (1, 1);
    for line in diff.lines() {
        if line.starts_with(HUNK_MARK) {
            patch.extend(numbered(starts.0, starts.1, hunk.drain(..)));
            starts = hunk_starts(line).unwrap_or((1, 1));
        } else if line.starts_with([' ', '+', '-']) {
            hunk.push(line);
        }
    }
    patch.extend(numbered(starts.0, starts.1, hunk.into_iter()));
    patch.truncate(BODY_MAX_LINES);
    patch
}

fn extension(id: &str, item: &Value) -> Vec<ChatItem> {
    match str_of(item, "kind") {
        "web.search" => vec![step(id, SEARCH_TOOL, str_of(item, "query"), Vec::new()), done(id, false, &[])],
        "image_gen.generation" => {
            let about = clip(str_of(item, "revisedPrompt"), LINE_MAX_CHARS);
            vec![step(id, IMAGE_TOOL, &about, Vec::new()), done(id, str_of(item, "status") == FAILED, &[])]
        }
        _ => Vec::new(),
    }
}

fn subagent(item: &Value) -> Vec<ChatItem> {
    let thread = str_of(item, "agent_thread_id");
    let name = str_of(item, "agent_path").rsplit('/').next().unwrap_or_default();
    match str_of(item, "kind") {
        "started" => vec![step(thread, AGENT_TOOL, name, Vec::new())],
        "completed" => vec![done(thread, false, &[])],
        "interrupted" => vec![done(thread, true, &[])],
        _ => Vec::new(),
    }
}

pub fn classic_items(line: &str) -> Vec<ChatItem> {
    if !line.contains(RESPONSE_ITEM) {
        return Vec::new();
    }
    let Ok(Line { kind, payload, timestamp }) = serde_json::from_str::<Line>(line) else { return Vec::new() };
    if kind != "response_item" {
        return Vec::new();
    }
    let logged = timestamp.as_deref().and_then(rfc3339_to_ms);
    classic_item(payload).into_iter().map(|item| item.stamped(logged)).collect()
}

fn classic_item(payload: Payload) -> Vec<ChatItem> {
    let call = payload.call_id.unwrap_or_default();
    match (payload.kind.as_str(), payload.role.as_deref()) {
        ("message", Some("user")) => asked(&payload.content),
        ("message", Some("assistant")) => said(&payload.content),
        ("function_call" | "custom_tool_call", _) => {
            let given = payload.arguments.as_deref().and_then(|text| serde_json::from_str::<Value>(text).ok());
            let command = given.as_ref().and_then(classic_command).or(payload.input);
            let name = payload.name.unwrap_or_default();
            match command {
                Some(command) => {
                    vec![step(&call, RUN_TOOL, &command, command.lines().map(str::to_string).collect())]
                }
                None => vec![step(&call, &name, &given.as_ref().map(detail).unwrap_or_default(), Vec::new())],
            }
        }
        ("function_call_output" | "custom_tool_call_output", _) => {
            vec![done(&call, false, &result_lines(&payload.output))]
        }
        _ => Vec::new(),
    }
}

fn classic_command(given: &Value) -> Option<String> {
    ["command", "cmd"].iter().find_map(|field| match given.get(*field)? {
        Value::String(command) => Some(command.clone()),
        Value::Array(parts) => parts.iter().filter_map(Value::as_str).next_back().map(str::to_string),
        _ => None,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn completed(item: Value) -> String {
        json!({ "type": "event_msg", "payload": { "type": "item_completed", "item": item } }).to_string()
    }

    #[test]
    fn a_codex_turn_reads_as_what_was_asked_said_ran_and_changed() {
        let asked = completed(
            json!({ "type": "UserMessage", "content": [{ "type": "local_image", "path": "a.png" }, { "type": "text", "text": "Fix it" }] }),
        );
        assert_eq!(items(&asked), vec![ChatItem::User { at: None, text: "Fix it".into() }]);
        let said = completed(json!({ "type": "AgentMessage", "content": [{ "type": "Text", "text": "On it" }] }));
        assert_eq!(items(&said), vec![ChatItem::Text { at: None, text: "On it".into() }]);
        let ran = completed(
            json!({ "type": "CommandExecution", "id": "e1", "command": ["pwsh", "-Command", "cargo test\necho ok"], "status": "failed", "exit_code": 1, "aggregated_output": "error: no\nmore" }),
        );
        assert_eq!(
            items(&ran),
            vec![
                ChatItem::Step {
                    at: None,
                    id: "e1".into(),
                    tool: RUN_TOOL.into(),
                    detail: "cargo test".into(),
                    body: vec!["cargo test".into(), "echo ok".into()]
                },
                ChatItem::Result {
                    at: None,
                    id: "e1".into(),
                    failed: true,
                    summary: "error: no".into(),
                    body: vec!["error: no".into(), "more".into()],
                    patch: vec![]
                },
            ]
        );
    }

    #[test]
    fn a_codex_edit_keeps_the_line_numbers_of_every_hunk() {
        let diff = "@@ -5,3 +5,3 @@\n keep\n-old\n+new\n@@ -40,1 +40,2 @@\n end\n+more\n";
        let change = completed(
            json!({ "type": "FileChange", "id": "f", "status": "completed", "changes": { "src/a.rs": { "type": "update", "unified_diff": diff } } }),
        );
        let read = items(&change);
        let ChatItem::Step { id, tool, body, .. } = &read[0] else { panic!("a step") };
        assert_eq!(
            (id.as_str(), tool.as_str(), body.as_slice()),
            ("f:0", EDIT_TOOL, &["- old".to_string(), "+ new".into(), "+ more".into()][..])
        );
        let ChatItem::Result { patch, .. } = &read[1] else { panic!("a result") };
        let shown: Vec<(u32, &str)> = patch.iter().map(|line| (line.at, line.text.as_str())).collect();
        assert_eq!(shown, [(5, " keep"), (6, "-old"), (6, "+new"), (40, " end"), (41, "+more")]);
    }

    #[test]
    fn a_codex_subagent_is_a_step_named_by_its_thread() {
        let activity = |kind: &str| {
            completed(
                json!({ "type": "SubAgentActivity", "id": "call", "kind": kind, "agent_thread_id": "t-9", "agent_path": "/root/reviewer" }),
            )
        };
        assert_eq!(items(&activity("started")), vec![step("t-9", AGENT_TOOL, "reviewer", Vec::new())]);
        assert_eq!(items(&activity("completed")), vec![done("t-9", false, &[])]);
        assert_eq!(items(&activity("interacted")), Vec::new());
    }

    #[test]
    fn older_codex_logs_read_from_their_messages_without_the_injected_context() {
        let line = |payload: Value| json!({ "type": "response_item", "payload": payload }).to_string();
        let message = |role: &str, text: &str| {
            line(json!({ "type": "message", "role": role, "content": [{ "type": "input_text", "text": text }] }))
        };
        assert_eq!(classic_items(&message("user", "# AGENTS.md instructions for /w\nrules")), Vec::new());
        assert_eq!(classic_items(&message("user", "<environment_context>x</environment_context>")), Vec::new());
        assert_eq!(classic_items(&message("developer", "note")), Vec::new());
        assert_eq!(classic_items(&message("user", "hello")), vec![ChatItem::User { at: None, text: "hello".into() }]);
        assert_eq!(classic_items(&message("assistant", "hi")), vec![ChatItem::Text { at: None, text: "hi".into() }]);
        let call = line(
            json!({ "type": "function_call", "name": "shell", "call_id": "c", "arguments": "{\"command\":[\"bash\",\"-lc\",\"ls\"]}" }),
        );
        assert_eq!(classic_items(&call), vec![step("c", RUN_TOOL, "ls", vec!["ls".into()])]);
        let output = line(json!({ "type": "function_call_output", "call_id": "c", "output": "a\nb" }));
        assert_eq!(classic_items(&output), vec![done("c", false, &["a".into(), "b".into()])]);
        assert_eq!(items(&call), Vec::new(), "a paginated log is read from its finished items only");
    }
}
