use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

use crate::bots::{Autonomy, Bot};
use crate::config::Config;
use crate::connectors::deliver;
use crate::launch::{self, NoReply, Reply};
use crate::model::AgentKind;
use crate::models;
use crate::orchestrator::engine::{self, Delivery};
use crate::orchestrator::one_line;
use crate::paths::{Home, create_private_dir};
use crate::tokens::{Counts, Spent};
use crate::util;

pub const TURN_TIMEOUT: Duration = Duration::from_secs(30 * 60);
pub const STALE_AFTER_MS: u64 = TURN_TIMEOUT.as_millis() as u64 + 60_000;
pub const INTERRUPTED: &str = "Octo stopped before the bot finished";
pub const MAX_TURN_OUTPUT_BYTES: u64 = 4 * 1024 * 1024;
pub const MAX_DENIALS: usize = 8;
const MAX_DETAIL_CHARS: usize = 300;
const MAX_PROBLEM_CHARS: usize = 300;
const PROMPT_FILE: &str = "prompt.txt";
const TURN_DIR: &str = "turn";
const MCP_FILE: &str = "mcp.json";
const MODEL_OPTION: &str = "--model";
const CODEX_MODEL_OPTION: &str = "-m";
const ADD_DIR_OPTION: &str = "--add-dir";
const RESUME_OPTION: &str = "--resume";
const SESSION_OPTION: &str = "--session-id";
const ALLOWED_TOOLS_OPTION: &str = "--allowedTools";
const PERMISSION_MODE_OPTION: &str = "--permission-mode";
const CODEX_SANDBOX_OPTION: &str = "-s";
const CODEX_PROMPT_FROM_STDIN: &str = "-";
const CODEX_RESUME: &str = "resume";
const NOT_AI: &str = "a bot needs an AI agent, not a terminal";

const CLAUDE_ARGS: [&str; 3] = ["-p", "--output-format", "json"];
const CODEX_ARGS: [&str; 5] = ["exec", "--skip-git-repo-check", "--color", "never", "--json"];
const RUN_ARGS: [&str; 3] = ["run", "--format", "json"];
const ANTIGRAVITY_ARGS: [&str; 6] =
    ["--input-format", "stream-json", "--output-format", "stream-json", "--disable-slash-commands", "--print="];
const GROK_ARGS: [&str; 3] = ["--no-auto-update", "--output-format", "plain"];
const QWEN_ARGS: [&str; 4] = ["-o", "json", "--chat-recording", "false"];
const KIMI_ARGS: [&str; 2] = ["--output-format", "stream-json"];
const PI_ARGS: [&str; 2] = ["-p", "--no-session"];
const CURSOR_ARGS: [&str; 4] = ["-p", "--output-format", "json", "--trust"];
const KIRO_ARGS: [&str; 3] = ["chat", "--no-interactive", "--v3"];

pub use crate::bots::Asked as Denial;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Answer {
    pub text: String,
    pub cost: Option<u64>,
    pub session: Option<String>,
    pub denied: Vec<Denial>,
    pub usage: Vec<(String, Counts)>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Turn {
    pub prompt: String,
    pub resume: Option<String>,
    pub allowed: Vec<String>,
    pub session: Option<String>,
}

impl Turn {
    pub fn new(prompt: impl Into<String>) -> Self {
        Turn { prompt: prompt.into(), resume: None, allowed: Vec::new(), session: None }
    }
}

pub fn supported(kind: AgentKind) -> bool {
    kind.is_ai()
}

fn owned(args: &[&str]) -> Vec<String> {
    args.iter().map(|arg| (*arg).to_string()).collect()
}

fn base_args(kind: AgentKind) -> Vec<String> {
    match kind {
        AgentKind::Claude => owned(&CLAUDE_ARGS),
        AgentKind::Codex => owned(&CODEX_ARGS),
        AgentKind::Kilo | AgentKind::Opencode => owned(&RUN_ARGS),
        AgentKind::Antigravity => owned(&ANTIGRAVITY_ARGS),
        AgentKind::Grok => owned(&GROK_ARGS),
        AgentKind::Qwen => owned(&QWEN_ARGS),
        AgentKind::Kimi => owned(&KIMI_ARGS),
        AgentKind::Pi => owned(&PI_ARGS),
        AgentKind::Cursor => owned(&CURSOR_ARGS),
        AgentKind::Kiro => owned(&KIRO_ARGS),
        AgentKind::Terminal => Vec::new(),
    }
}

fn autonomy_args(kind: AgentKind, level: Autonomy) -> Vec<String> {
    if level == Autonomy::FullAccess {
        return launch::bypass_flag(kind).map(|flag| vec![flag.to_string()]).unwrap_or_default();
    }
    let args: &[&str] = match (kind, level) {
        (AgentKind::Claude, Autonomy::FolderOnly) => &[PERMISSION_MODE_OPTION, "acceptEdits"],
        (AgentKind::Claude, _) => &[PERMISSION_MODE_OPTION, "default"],
        (AgentKind::Codex, Autonomy::FolderOnly) => &[CODEX_SANDBOX_OPTION, "workspace-write"],
        (AgentKind::Codex, _) => &[CODEX_SANDBOX_OPTION, "read-only"],
        (AgentKind::Antigravity, Autonomy::FolderOnly) => &["--mode", "accept-edits"],
        (AgentKind::Qwen, Autonomy::FolderOnly) => &["--approval-mode", "auto-edit"],
        (AgentKind::Cursor, Autonomy::AskBefore) => &["--mode", "ask"],
        _ => &[],
    };
    owned(args)
}

fn model_args(kind: AgentKind, model: Option<&str>) -> Vec<String> {
    let Some(model) = model.filter(|model| models::is_valid_id(model)) else { return Vec::new() };
    let option = if kind == AgentKind::Codex { CODEX_MODEL_OPTION } else { MODEL_OPTION };
    vec![option.to_string(), model.to_string()]
}

pub fn args(bot: &Bot, memory: Option<&Path>, turn: &Turn, connectors: &[String]) -> Result<Vec<String>, String> {
    if !supported(bot.agent) {
        return Err(NOT_AI.to_string());
    }
    let kind = bot.agent;
    let resume = turn.resume.as_deref().filter(|id| launch::is_safe_session_id(id));
    let mut args = base_args(kind);
    if kind == AgentKind::Codex
        && let Some(session) = resume
    {
        args.extend([CODEX_RESUME.to_string(), session.to_string()]);
    }
    args.extend(autonomy_args(kind, bot.effective_autonomy()));
    args.extend(model_args(kind, bot.model.as_deref()));
    if let Some(memory) = memory.filter(|_| matches!(kind, AgentKind::Claude | AgentKind::Codex)) {
        args.extend([ADD_DIR_OPTION.to_string(), memory.to_string_lossy().into_owned()]);
    }
    if kind == AgentKind::Claude {
        if let Some(session) = resume {
            args.extend([RESUME_OPTION.to_string(), session.to_string()]);
        } else if let Some(session) = turn.session.as_deref().filter(|id| util::is_uuid(id)) {
            args.extend([SESSION_OPTION.to_string(), session.to_string()]);
        }
        let allowed: Vec<&String> = turn.allowed.iter().filter(|tool| is_tool_name(tool)).collect();
        if !allowed.is_empty() {
            args.push(ALLOWED_TOOLS_OPTION.to_string());
            args.extend(allowed.into_iter().cloned());
        }
    }
    args.extend(connectors.iter().cloned());
    if kind == AgentKind::Codex {
        args.push(CODEX_PROMPT_FROM_STDIN.to_string());
    }
    Ok(args)
}

fn is_tool_name(tool: &str) -> bool {
    !tool.is_empty()
        && tool.len() <= 128
        && tool.chars().all(|char| char.is_ascii_alphanumeric() || matches!(char, '_' | '-' | '.'))
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ClaudeUsage {
    #[serde(rename = "inputTokens")]
    input: u64,
    #[serde(rename = "outputTokens")]
    output: u64,
    #[serde(rename = "cacheReadInputTokens")]
    cache_read: u64,
    #[serde(rename = "cacheCreationInputTokens")]
    cache_write: u64,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ClaudeDenial {
    tool_name: String,
    tool_input: Value,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ClaudeResult {
    result: Option<String>,
    is_error: bool,
    session_id: Option<String>,
    total_cost_usd: Option<f64>,
    permission_denials: Vec<ClaudeDenial>,
    #[serde(rename = "modelUsage")]
    model_usage: std::collections::BTreeMap<String, ClaudeUsage>,
}

fn last_line(text: &str) -> &str {
    text.lines().rev().map(str::trim).find(|line| !line.is_empty()).unwrap_or_default()
}

fn problem(kind: AgentKind, said: &str) -> String {
    let said = one_line(said, MAX_PROBLEM_CHARS);
    if said.is_empty() { format!("{} gave no answer", kind.label()) } else { format!("{}: {said}", kind.label()) }
}

fn denial_detail(input: &Value) -> String {
    let wanted = ["command", "file_path", "path", "url", "pattern"];
    let detail = wanted
        .iter()
        .find_map(|key| input.get(*key).and_then(Value::as_str).map(str::to_string))
        .unwrap_or_else(|| if input.is_null() { String::new() } else { input.to_string() });
    one_line(&detail, MAX_DETAIL_CHARS)
}

fn micro_usd(cost: f64) -> Option<u64> {
    (cost.is_finite() && cost >= 0.0).then(|| (cost * 1_000_000.0).round() as u64)
}

fn claude_answer(reply: &Reply) -> Result<Answer, String> {
    let kind = AgentKind::Claude;
    let Ok(parsed) = serde_json::from_str::<ClaudeResult>(last_line(&reply.output)) else {
        let complaint = last_line(&reply.errors);
        return Err(problem(kind, if complaint.is_empty() { &reply.output } else { complaint }));
    };
    let text = parsed.result.unwrap_or_default();
    if parsed.is_error {
        return Err(problem(kind, if text.is_empty() { last_line(&reply.errors) } else { &text }));
    }
    let mut denied: Vec<Denial> = Vec::new();
    for denial in parsed.permission_denials {
        let item = Denial { tool: denial.tool_name, detail: denial_detail(&denial.tool_input) };
        if is_tool_name(&item.tool) && !denied.contains(&item) && denied.len() < MAX_DENIALS {
            denied.push(item);
        }
    }
    let usage = parsed
        .model_usage
        .into_iter()
        .filter(|(model, _)| !model.trim().is_empty())
        .map(|(model, used)| {
            let counts = Counts {
                input: used.input,
                output: used.output,
                cache_read: used.cache_read,
                cache_write: used.cache_write,
            };
            (model, counts)
        })
        .collect();
    Ok(Answer {
        text,
        cost: parsed.total_cost_usd.and_then(micro_usd),
        session: parsed.session_id.filter(|id| launch::is_safe_session_id(id)),
        denied,
        usage,
    })
}

fn codex_answer(reply: &Reply) -> Result<Answer, String> {
    let mut answer = Answer::default();
    let mut failure = None;
    for line in reply.output.lines() {
        let Ok(event) = serde_json::from_str::<Value>(line.trim()) else { continue };
        match event.get("type").and_then(Value::as_str).unwrap_or_default() {
            "thread.started" => {
                answer.session = event
                    .get("thread_id")
                    .and_then(Value::as_str)
                    .filter(|id| launch::is_safe_session_id(id))
                    .map(str::to_string);
            }
            "item.completed" => {
                let item = event.get("item").unwrap_or(&Value::Null);
                if item.get("type").and_then(Value::as_str) == Some("agent_message")
                    && let Some(text) = item.get("text").and_then(Value::as_str)
                {
                    answer.text = text.to_string();
                }
            }
            "turn.failed" | "error" => {
                let message = event
                    .pointer("/error/message")
                    .or_else(|| event.get("message"))
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                failure = Some(message.to_string());
            }
            _ => {}
        }
    }
    match (answer.text.trim().is_empty(), failure) {
        (true, Some(message)) => Err(problem(AgentKind::Codex, &message)),
        (true, None) => Err(problem(AgentKind::Codex, last_line(&reply.errors))),
        (false, _) => Ok(answer),
    }
}

pub fn answer_of(kind: AgentKind, reply: &Reply) -> Result<Answer, String> {
    match kind {
        AgentKind::Claude => claude_answer(reply),
        AgentKind::Codex => codex_answer(reply),
        _ => engine::answer_of(kind, reply).map(|text| Answer { text, ..Answer::default() }),
    }
}

pub fn spent(answer: &Answer, at: u64) -> Vec<Spent> {
    let session = answer.session.as_deref().unwrap_or("turn");
    answer
        .usage
        .iter()
        .map(|(model, counts)| Spent {
            at,
            model: model.clone(),
            counts: *counts,
            key: format!("bot:{session}:{at}:{model}"),
        })
        .collect()
}

fn not_answered(kind: AgentKind, failure: NoReply) -> String {
    match failure {
        NoReply::NotStarted(reason) => format!("{} could not start: {reason}", kind.label()),
        NoReply::TimedOut => format!("{} did not finish within {} minutes", kind.label(), TURN_TIMEOUT.as_secs() / 60),
        NoReply::Unreadable => format!("{} did not answer: its output could not be read", kind.label()),
    }
}

pub fn turn_dir(home: &Home, bot: u64) -> PathBuf {
    home.bot_memory_dir(bot).with_file_name(TURN_DIR)
}

pub fn run(config: &Config, home: &Home, bot: &Bot, turn: &Turn, spawned: impl FnOnce(u32)) -> Result<Answer, String> {
    let kind = bot.agent;
    let (command, own) =
        config.agent(kind).map(|(command, args)| (command.to_string(), args.to_vec())).ok_or(NOT_AI)?;
    let own = if bot.model.is_some() { launch::without_model(own, kind) } else { own };
    let work = turn_dir(home, bot.id);
    create_private_dir(&work).map_err(|err| err.to_string())?;
    let memory = bot.memory.then(|| bot.memory_dir(home));
    if let Some(memory) = &memory {
        let _ = fs::create_dir_all(memory);
    }
    let delivered = deliver::prepare_headless(home, kind, &work.join(MCP_FILE), &bot.connectors);
    let mut turn_args = args(bot, memory.as_deref(), turn, &delivered.delivery.args)?;
    let file = (engine::delivery(kind) == Delivery::File).then(|| work.join(PROMPT_FILE));
    if let Some(file) = &file {
        fs::write(file, &turn.prompt).map_err(|err| err.to_string())?;
    }
    turn_args.extend(engine::prompt_args(kind, &turn.prompt, file.as_deref()));
    let all: Vec<String> = match kind {
        AgentKind::Kiro => turn_args.into_iter().chain(own).collect(),
        _ => own.into_iter().chain(turn_args).collect(),
    };
    let program = launch::resolve_program(&command).map_err(|err| err.to_string())?;
    let (program, all) = launch::wrap_for_platform(program, all).map_err(|err| err.to_string())?;
    let mut command = Command::new(program);
    engine::without_inherited(command.args(all).current_dir(&bot.folder), false);
    command.envs(delivered.env.iter().cloned());
    let reply = launch::command_reply(
        &mut command,
        engine::engine_input(kind, &turn.prompt),
        MAX_TURN_OUTPUT_BYTES,
        TURN_TIMEOUT,
        spawned,
    );
    if let Some(file) = &file {
        let _ = fs::remove_file(file);
    }
    let _ = fs::remove_file(work.join(MCP_FILE));
    answer_of(kind, &reply.map_err(|failure| not_answered(kind, failure))?)
}

pub fn approved(denied: &[Denial]) -> String {
    let wanted: Vec<String> = denied
        .iter()
        .map(|denial| {
            if denial.detail.is_empty() { denial.tool.clone() } else { format!("{} ({})", denial.tool, denial.detail) }
        })
        .collect();
    format!("The user approved what you asked to do: {}. Go ahead with it now and finish the task.", wanted.join("; "))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bots::{Draft, Triggers};

    fn bot(kind: AgentKind, autonomy: Autonomy) -> Bot {
        let mut draft = Draft::new("n", "i", kind, "/w");
        draft.autonomy = autonomy;
        draft.triggers = Triggers::default();
        let mut all = crate::bots::Bots::default();
        let id = all.add(&draft, 1, &|_| 0).unwrap();
        all.find(id).unwrap().clone()
    }

    fn reply(output: &str) -> Reply {
        Reply { output: output.to_string(), errors: String::new(), code: Some(0) }
    }

    #[test]
    fn a_claude_turn_runs_headless_with_tools_and_the_permission_mode_of_its_autonomy() {
        let turn = Turn::new("hi");
        let folder = args(&bot(AgentKind::Claude, Autonomy::FolderOnly), None, &turn, &[]).unwrap();
        assert_eq!(folder, ["-p", "--output-format", "json", "--permission-mode", "acceptEdits"]);
        let ask = args(&bot(AgentKind::Claude, Autonomy::AskBefore), Some(Path::new("/m")), &turn, &[]).unwrap();
        assert_eq!(ask, ["-p", "--output-format", "json", "--permission-mode", "default", "--add-dir", "/m"]);
        assert!(!ask.iter().any(|arg| arg == "--tools" || arg == "--no-session-persistence"));
    }

    #[test]
    fn a_followed_claude_turn_names_its_session_and_a_resumed_one_keeps_its_own() {
        let id = "67411035-46b8-49b7-842b-4863417d63f0";
        let claude = bot(AgentKind::Claude, Autonomy::FolderOnly);
        let named = |turn: Turn, bot: &Bot| args(bot, None, &turn, &[]).unwrap().contains(&SESSION_OPTION.to_string());
        let followed = Turn { session: Some(id.into()), ..Turn::new("go") };
        assert!(args(&claude, None, &followed, &[]).unwrap().ends_with(&[SESSION_OPTION.into(), id.into()]));
        assert!(!named(Turn { resume: Some(id.into()), ..followed.clone() }, &claude));
        assert!(!named(Turn { session: Some("--evil".into()), ..Turn::new("go") }, &claude));
        assert!(!named(followed, &bot(AgentKind::Codex, Autonomy::FolderOnly)));
    }

    #[test]
    fn an_approved_claude_turn_resumes_its_session_with_only_the_tools_it_asked_for() {
        let turn = Turn {
            prompt: "go".into(),
            resume: Some("67411035-46b8-49b7-842b-4863417d63f0".into()),
            allowed: vec!["Write".into(), "Bash; rm -rf".into(), String::new()],
            session: None,
        };
        let args =
            args(&bot(AgentKind::Claude, Autonomy::AskBefore), None, &turn, &["--mcp-config".into(), "/f".into()])
                .unwrap();
        let tail: Vec<&str> = args.iter().skip(5).map(String::as_str).collect();
        assert_eq!(
            tail,
            ["--resume", "67411035-46b8-49b7-842b-4863417d63f0", "--allowedTools", "Write", "--mcp-config", "/f"]
        );
        let unsafe_resume = Turn { resume: Some("../x; y".into()), ..Turn::new("go") };
        assert!(
            !super::args(&bot(AgentKind::Claude, Autonomy::AskBefore), None, &unsafe_resume, &[])
                .unwrap()
                .contains(&"--resume".to_string())
        );
    }

    #[test]
    fn a_codex_turn_uses_the_sandbox_of_its_autonomy_and_reads_the_prompt_from_stdin() {
        let turn = Turn::new("hi");
        let folder = args(&bot(AgentKind::Codex, Autonomy::FolderOnly), None, &turn, &[]).unwrap();
        assert_eq!(
            folder,
            ["exec", "--skip-git-repo-check", "--color", "never", "--json", "-s", "workspace-write", "-"]
        );
        let ask = args(&bot(AgentKind::Codex, Autonomy::AskBefore), None, &turn, &[]).unwrap();
        assert!(ask.windows(2).any(|pair| pair == ["-s", "read-only"]));
        let resumed = Turn { resume: Some("0199a213-81c0-7800-8aa1-bbab2a035a53".into()), ..Turn::new("hi") };
        let args = args(&bot(AgentKind::Codex, Autonomy::FolderOnly), None, &resumed, &[]).unwrap();
        assert_eq!(
            &args[..7],
            [
                "exec",
                "--skip-git-repo-check",
                "--color",
                "never",
                "--json",
                "resume",
                "0199a213-81c0-7800-8aa1-bbab2a035a53"
            ]
        );
        assert_eq!(args.last().map(String::as_str), Some("-"));
    }

    #[test]
    fn every_ai_kind_has_a_headless_turn_and_full_access_uses_its_own_bypass() {
        for kind in AgentKind::ALL.iter().copied().filter(|kind| kind.is_ai()) {
            let mut full = bot(AgentKind::Claude, Autonomy::FullAccess);
            full.agent = kind;
            let args = args(&full, None, &Turn::new("x"), &[]).unwrap();
            assert!(!args.is_empty(), "{kind:?}");
            if let Some(flag) = launch::bypass_flag(kind) {
                assert!(args.iter().any(|arg| arg == flag), "{kind:?}");
            }
            assert!(
                !args.iter().any(|arg| arg == "--no-tools" || arg == "read-only" && kind != AgentKind::Codex),
                "{kind:?}"
            );
        }
        let mut terminal = bot(AgentKind::Claude, Autonomy::FolderOnly);
        terminal.agent = AgentKind::Terminal;
        assert!(args(&terminal, None, &Turn::new("x"), &[]).is_err());
    }

    #[test]
    fn the_claude_answer_gives_the_text_cost_session_usage_and_what_was_denied() {
        let output = r#"{"type":"result","is_error":false,"result":"Done.","session_id":"67411035-46b8-49b7-842b-4863417d63f0",
            "total_cost_usd":0.0125,"modelUsage":{"claude-haiku-5-5":{"inputTokens":4,"outputTokens":1396,"cacheReadInputTokens":81853,"cacheCreationInputTokens":55085}},
            "permission_denials":[{"tool_name":"Write","tool_input":{"file_path":"C:\\w\\a.txt","content":"hi"}},
            {"tool_name":"Write","tool_input":{"file_path":"C:\\w\\a.txt","content":"hi"}},{"tool_name":"Bash","tool_input":{"command":"ls"}}]}"#
            .replace('\n', " ");
        let answer = answer_of(AgentKind::Claude, &reply(&output)).unwrap();
        assert_eq!((answer.text.as_str(), answer.cost), ("Done.", Some(12_500)));
        assert_eq!(answer.session.as_deref(), Some("67411035-46b8-49b7-842b-4863417d63f0"));
        assert_eq!(
            answer.denied,
            [
                Denial { tool: "Write".into(), detail: "C:\\w\\a.txt".into() },
                Denial { tool: "Bash".into(), detail: "ls".into() }
            ]
        );
        assert_eq!(answer.usage[0].0, "claude-haiku-5-5");
        assert_eq!(answer.usage[0].1.output, 1396);
        let spent = spent(&answer, 5);
        assert_eq!((spent.len(), spent[0].counts.cache_read), (1, 81853));
        let asking =
            crate::bots::Asking { at: 1, chat: true, session: "s".into(), asked: answer.denied.clone(), folder: None };
        assert_eq!(asking.request(), "Write: C:\\w\\a.txt\nBash: ls");
        assert!(approved(&answer.denied).contains("Write (C:\\w\\a.txt); Bash (ls)"));
    }

    #[test]
    fn a_failed_or_unreadable_claude_answer_is_an_error_with_what_it_said() {
        let failed = answer_of(AgentKind::Claude, &reply(r#"{"is_error":true,"result":"Credit balance is too low"}"#));
        assert_eq!(failed.unwrap_err(), "claude: Credit balance is too low");
        let garbled = Reply { output: "boom".into(), errors: "not logged in".into(), code: Some(1) };
        assert_eq!(answer_of(AgentKind::Claude, &garbled).unwrap_err(), "claude: not logged in");
    }

    #[test]
    fn the_codex_answer_is_its_last_agent_message_with_the_thread_id() {
        let output = [
            r#"{"type":"thread.started","thread_id":"0199a213-81c0-7800-8aa1-bbab2a035a53"}"#,
            r#"{"type":"item.completed","item":{"id":"i0","type":"reasoning","text":"thinking"}}"#,
            r#"{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":"First."}}"#,
            r#"{"type":"item.completed","item":{"id":"i2","type":"agent_message","text":"All done."}}"#,
            r#"{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":2}}"#,
        ]
        .join("\n");
        let answer = answer_of(AgentKind::Codex, &reply(&output)).unwrap();
        assert_eq!(
            (answer.text.as_str(), answer.session.as_deref()),
            ("All done.", Some("0199a213-81c0-7800-8aa1-bbab2a035a53"))
        );
        let failed = answer_of(AgentKind::Codex, &reply(r#"{"type":"turn.failed","error":{"message":"usage limit"}}"#));
        assert_eq!(failed.unwrap_err(), "codex: usage limit");
    }

    #[test]
    fn the_other_kinds_answer_with_the_text_of_their_headless_engine() {
        let answer = answer_of(AgentKind::Grok, &reply("Here it is.\n")).unwrap();
        assert_eq!((answer.text.as_str(), answer.cost, answer.session), ("Here it is.\n", None, None));
    }

    #[test]
    #[ignore = "asks the real Claude CLI, which costs money"]
    fn a_real_claude_bot_asks_before_writing_and_writes_once_approved() {
        let root = std::env::temp_dir().join(format!("octo-live-bot-{}", std::process::id()));
        let folder = root.join("work");
        std::fs::create_dir_all(&folder).unwrap();
        let home = Home::at(root.join("home"));
        std::fs::create_dir_all(home.root()).unwrap();
        let config = Config::load_or_init(&home).unwrap();
        let mut bot = bot(AgentKind::Claude, Autonomy::AskBefore);
        bot.folder = folder.display().to_string();
        bot.model = Some("haiku".into());
        let first = Turn::new(
            "Create a file named hello.txt in the current folder containing the word hi. Do not ask me, just try.",
        );
        let asked = run(&config, &home, &bot, &first, |_| {}).unwrap();
        eprintln!("first: {:?} cost {:?} denied {:?}", asked.text, asked.cost, asked.denied);
        assert!(!asked.denied.is_empty(), "the write was refused and reported");
        assert!(!folder.join("hello.txt").exists());
        let approved = Turn {
            prompt: approved(&asked.denied),
            resume: asked.session.clone(),
            allowed: asked.denied.iter().map(|denial| denial.tool.clone()).collect(),
            session: None,
        };
        let done = run(&config, &home, &bot, &approved, |_| {}).unwrap();
        eprintln!("second: {:?} cost {:?} denied {:?}", done.text, done.cost, done.denied);
        assert!(folder.join("hello.txt").exists(), "written once approved");
        assert!(!spent(&done, 1).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }
}
