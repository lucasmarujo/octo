use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::chat::PendingCall;
use crate::util::fnv1a64;

const WINDOW: usize = 24;
const GAP: usize = 4;
const QUESTION_GAP: usize = 4;
const CONTEXT_LINES: usize = 3;
const FINGERPRINT_CHARS: usize = 24;
const MAX_TEXT_CHARS: usize = 400;
const FRAME: &[char] = &['│', '┃', '|', '╭', '╮', '╰', '╯', '─', '━', '┌', '┐', '└', '┘'];
const POINTERS: &[char] = &['❯', '›', '>', '▶', '●', '○', '*'];
const DENIALS: &[&str] = &["no", "reject", "deny", "cancel", "decline"];
const APPROVALS: &[&str] = &["yes", "allow", "approve", "proceed", "accept"];
const LASTING: &[&str] = &["don't ask again", "don’t ask again", "always", "for this session", "during this session"];
const WRITING: &[&str] = &["type something", "type your"];
const HINT_KEYS: &[&str] = &["esc", "tab", "shift+tab", "enter", "ctrl+"];
const ENTER_CONTINUES: &str = "enter continue";
const QUESTION_TOOL: &str = "AskUserQuestion";

const INPUT_BORDER: char = '─';
const MODES: [(&str, Mode); 4] = [
    ("accept edits on", Mode::AcceptEdits),
    ("plan mode on", Mode::Plan),
    ("auto mode on", Mode::Auto),
    ("bypass permissions on", Mode::Bypass),
];

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Default,
    AcceptEdits,
    Plan,
    Auto,
    Bypass,
}

pub fn claude_mode(rows: &[String]) -> Option<Mode> {
    let border = |row: &String| !row.trim().is_empty() && row.trim().chars().all(|c| c == INPUT_BORDER);
    let below = rows.iter().rposition(border)? + 1;
    let footer = rows[below..].join(" ").to_lowercase();
    Some(MODES.iter().find(|(mark, _)| footer.contains(mark)).map_or(Mode::Default, |(_, mode)| *mode))
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Allow,
    Always,
    Deny,
    Write,
    Other,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    pub key: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub description: String,
    pub role: Role,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Ask {
    pub id: String,
    pub question: String,
    pub context: Vec<String>,
    pub options: Vec<Choice>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub detail: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub body: Vec<String>,
    #[serde(default)]
    pub insertions: usize,
    #[serde(default)]
    pub deletions: usize,
}

fn cut(text: &str) -> String {
    text.chars().take(MAX_TEXT_CHARS).collect()
}

fn unframed(line: &str) -> &str {
    line.trim().trim_matches(FRAME).trim()
}

fn numbered(line: &str) -> Option<(u32, &str)> {
    let item = line.trim_start_matches(POINTERS).trim_start();
    let digit = item.chars().next()?.to_digit(10).filter(|digit| *digit > 0)?;
    let label = item[1..].strip_prefix(['.', ')'])?;
    (label.starts_with(' ') && !label.trim().is_empty()).then(|| (digit, label.trim()))
}

fn without_hint(label: &str) -> &str {
    let Some(open) = label.rfind('(').filter(|_| label.ends_with(')')) else { return label };
    let hint = label[open + 1..].to_lowercase();
    if HINT_KEYS.iter().any(|key| hint.starts_with(key)) { label[..open].trim_end() } else { label }
}

fn role(label: &str) -> Role {
    let lower = label.to_lowercase();
    let first = lower.split(|c: char| !c.is_alphanumeric()).next().unwrap_or_default();
    if WRITING.iter().any(|mark| lower.starts_with(mark)) {
        Role::Write
    } else if DENIALS.contains(&first) {
        Role::Deny
    } else if LASTING.iter().any(|mark| lower.contains(mark)) {
        Role::Always
    } else if APPROVALS.contains(&first) {
        Role::Allow
    } else {
        Role::Other
    }
}

fn tail_of(rows: &[String]) -> Vec<&str> {
    rows[rows.len().saturating_sub(WINDOW)..].iter().map(|row| unframed(row)).collect()
}

pub fn waits_for_enter(rows: &[String]) -> bool {
    tail_of(rows).iter().any(|line| line.starts_with(ENTER_CONTINUES))
}

pub fn points_at(rows: &[String], key: &str) -> bool {
    tail_of(rows)
        .iter()
        .filter(|line| line.starts_with(POINTERS))
        .filter_map(|line| numbered(line))
        .any(|(number, _)| number.to_string() == key)
}

fn asked_inside(line: &str) -> Option<(&str, &str)> {
    let at = line.find("? ")? + 1;
    Some((&line[..at], line[at..].trim()))
}

pub fn read(rows: &[String]) -> Option<Ask> {
    let tail = tail_of(rows);
    let found: Vec<(usize, u32, &str)> =
        tail.iter().enumerate().filter_map(|(at, line)| numbered(line).map(|(key, label)| (at, key, label))).collect();
    let mut group: Vec<(usize, u32, &str)> = vec![*found.last()?];
    for item in found.iter().rev().skip(1) {
        let next = group[group.len() - 1];
        if item.1 + 1 != next.1 || next.0 - item.0 > GAP {
            break;
        }
        group.push(*item);
    }
    group.reverse();
    if group[0].1 != 1 || group.len() < 2 {
        return None;
    }
    let options = group
        .iter()
        .enumerate()
        .map(|(position, (at, key, label))| {
            let until = group.get(position + 1).map_or(at + 1, |next| next.0);
            let more = tail[at + 1..until].iter().copied().filter(|line| !line.is_empty());
            let whole = std::iter::once(*label).chain(more).collect::<Vec<_>>().join(" ");
            let label = cut(without_hint(whole.trim()));
            Choice { key: key.to_string(), role: role(&label), label, description: String::new() }
        })
        .collect();
    let first = group[0].0;
    let above: Vec<usize> = (0..first).rev().filter(|at| !tail[*at].is_empty()).take(QUESTION_GAP).collect();
    let asked = above.iter().copied().find(|at| tail[*at].ends_with('?'));
    let inside = above.iter().find_map(|at| Some((*at, asked_inside(tail[*at])?))).filter(|_| asked.is_none());
    let (question, context) = match (asked.or_else(|| above.first().copied()), inside) {
        (None, _) => (String::new(), Vec::new()),
        (_, Some((at, (question, more)))) => {
            let lines =
                std::iter::once(more).chain(tail[at + 1..first].iter().copied()).filter(|line| !line.is_empty());
            (cut(question), lines.take(CONTEXT_LINES).map(cut).collect())
        }
        (Some(asked), None) => {
            let mut between: Vec<usize> = above.into_iter().filter(|at| *at > asked).collect();
            if between.is_empty() {
                between = (0..asked).rev().filter(|at| !tail[*at].is_empty()).take(CONTEXT_LINES).collect();
            }
            between.truncate(CONTEXT_LINES);
            between.reverse();
            (cut(tail[asked]), between.into_iter().map(|at| cut(tail[at])).collect())
        }
    };
    let mut ask = Ask { question, context, options, ..Ask::default() };
    ask.id = identity(&ask);
    Some(ask)
}

fn identity(ask: &Ask) -> String {
    let options = ask.options.iter().map(|option| option.label.as_str());
    let shown: Vec<&str> =
        std::iter::once(ask.question.as_str()).chain(ask.context.iter().map(String::as_str)).chain(options).collect();
    format!("{:016x}", fnv1a64(shown.join("\n").as_bytes()))
}

fn asked_by_tool(ask: &mut Ask, input: &Value) {
    let shown = |text: &str| ask.options.iter().any(|option| option.label.starts_with(text));
    let questions = input.get("questions").and_then(Value::as_array).into_iter().flatten();
    let options_of = |question: &Value| -> Vec<(String, String)> {
        let text = |option: &Value, field: &str| option.get(field).and_then(Value::as_str).map(cut).unwrap_or_default();
        let options = question.get("options").and_then(Value::as_array).into_iter().flatten();
        options.map(|option| (text(option, "label"), text(option, "description"))).collect()
    };
    let matching = questions
        .map(|question| (question, options_of(question)))
        .find(|(_, options)| !options.is_empty() && options.iter().all(|(label, _)| shown(label)));
    let Some((question, known)) = matching else { return };
    if let Some(text) = question.get("question").and_then(Value::as_str) {
        ask.question = cut(text);
        ask.context.clear();
    }
    for (option, (label, description)) in ask.options.iter_mut().zip(known) {
        if option.label.starts_with(&label) {
            option.label = label;
            option.description = description;
            option.role = Role::Other;
        }
    }
}

fn squeezed(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace() && !FRAME.contains(c)).collect()
}

fn names(screen: &str, call: &PendingCall) -> bool {
    let detail = squeezed(&call.detail);
    let file = detail.rsplit(['/', '\\']).next().unwrap_or_default();
    let start: String = detail.chars().take(FINGERPRINT_CHARS).collect();
    !detail.is_empty() && (screen.contains(&start) || (!file.is_empty() && screen.contains(file)))
}

impl Ask {
    pub fn about(mut self, calls: Vec<PendingCall>, rows: &[String]) -> Self {
        let screen = squeezed(&rows.join(""));
        let Some(call) = calls.into_iter().find(|call| call.tool == QUESTION_TOOL || names(&screen, call)) else {
            return self;
        };
        if call.tool == QUESTION_TOOL {
            asked_by_tool(&mut self, &call.input);
        } else {
            self.detail = call.detail;
            self.insertions = call.body.iter().filter(|line| line.starts_with("+ ")).count();
            self.deletions = call.body.iter().filter(|line| line.starts_with("- ")).count();
            self.body = call.body;
        }
        self.tool = Some(call.tool);
        self
    }

    pub fn option(&self, key: &str) -> Option<&Choice> {
        self.options.iter().find(|option| option.key == key)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn rows(screen: &str) -> Vec<String> {
        screen.lines().map(str::to_string).collect()
    }

    fn roles(ask: &Ask) -> Vec<Role> {
        ask.options.iter().map(|option| option.role).collect()
    }

    const PERMISSION: &str = "────────\n Bash command\n\n   cargo test --release\n   Run the tests\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don't ask again for cargo test commands in\n      C:\\work\n   3. No, and tell Claude what to do differently (esc)\n\n Esc to cancel · Tab to amend";

    #[test]
    fn a_permission_menu_reads_as_a_question_with_what_each_option_does() {
        let ask = read(&rows(PERMISSION)).unwrap();
        assert_eq!(ask.question, "Do you want to proceed?");
        assert_eq!(ask.context, ["Bash command", "cargo test --release", "Run the tests"]);
        assert_eq!(roles(&ask), [Role::Allow, Role::Always, Role::Deny]);
        assert_eq!(ask.options[1].label, "Yes, and don't ask again for cargo test commands in C:\\work");
        assert_eq!(ask.options[2].label, "No, and tell Claude what to do differently");
        assert_eq!(ask.option("3").unwrap().role, Role::Deny);
        assert_eq!(ask.option("4"), None);
    }

    #[test]
    fn a_menu_that_only_moves_with_a_number_says_so_and_shows_where_it_points() {
        let trust = " Folder access\n C:\\work\n\n Trust this folder? Codex can read and run files here.\n Your trust decision will be saved.\n\n› 1. Trust and continue\n  2. Back to Agent Command Center\n\n enter continue · esc back · ctrl+c quit";
        let ask = read(&rows(trust)).unwrap();
        assert_eq!(ask.question, "Trust this folder?");
        assert_eq!(ask.context, ["Codex can read and run files here.", "Your trust decision will be saved."]);
        assert!(waits_for_enter(&rows(trust)) && !waits_for_enter(&rows(PERMISSION)));
        assert!(points_at(&rows(trust), "1") && !points_at(&rows(trust), "2"));
    }

    #[test]
    fn the_same_menu_keeps_its_identity_and_another_one_does_not() {
        let ask = read(&rows(PERMISSION)).unwrap();
        let moved = PERMISSION.replace("❯ 1. Yes", "  1. Yes").replace("   3. No", " ❯ 3. No");
        assert_eq!(read(&rows(&moved)).unwrap().id, ask.id, "the pointer is not the question");
        assert_ne!(read(&rows(&PERMISSION.replace("cargo test", "rm -rf"))).unwrap().id, ask.id);
    }

    #[test]
    fn the_permission_mode_is_the_one_below_the_message_box() {
        let footer = |text: &str| rows(&format!("● plan mode on\n────────\n❯ \n────────\n  {text}"));
        assert_eq!(claude_mode(&footer("⏵⏵ accept edits on (shift+tab to cycle)")), Some(Mode::AcceptEdits));
        assert_eq!(claude_mode(&footer("⏸ plan mode on (shift+tab to cycle)")), Some(Mode::Plan));
        assert_eq!(claude_mode(&footer("⏵⏵ bypass permissions on · 1 shell")), Some(Mode::Bypass));
        assert_eq!(claude_mode(&footer("? for shortcuts")), Some(Mode::Default));
        assert_eq!(claude_mode(&rows("starting")), None);
    }

    #[test]
    fn a_numbered_list_that_does_not_start_at_one_or_a_plain_prompt_is_no_menu() {
        assert_eq!(read(&rows("> hello\n  2. two\n  3. three")), None);
        assert_eq!(read(&rows("  1. only one")), None);
        assert_eq!(read(&rows("nothing here")), None);
        assert_eq!(read(&[]), None);
    }

    #[test]
    fn what_the_agent_wants_to_do_comes_from_its_own_call() {
        let call = PendingCall {
            tool: "Edit".into(),
            detail: "cargo test --release".into(),
            body: vec!["- a".into(), "+ b".into(), "+ c".into()],
            input: json!({}),
        };
        let other = PendingCall { tool: "Bash".into(), detail: "sleep 60".into(), ..PendingCall::default() };
        let ask = read(&rows(PERMISSION)).unwrap().about(vec![other, call], &rows(PERMISSION));
        assert_eq!((ask.tool.as_deref(), ask.detail.as_str()), (Some("Edit"), "cargo test --release"));
        assert_eq!((ask.insertions, ask.deletions), (2, 1));
    }

    #[test]
    fn a_question_of_the_agent_keeps_the_label_and_the_description_apart() {
        let screen = " ☐ Branch\n\n Which branch?\n\n ❯ 1. main\n      What people use today\n   2. next\n      The new one\n   3. Type something.\n────────\n   4. Chat about this\n\n Enter to select";
        let input = json!({ "questions": [
            { "question": "Which color?", "options": [{ "label": "red", "description": "" }] },
            { "question": "Which branch?", "options": [{ "label": "main", "description": "What people use today" }, { "label": "next", "description": "The new one" }] },
        ] });
        let call = PendingCall { tool: QUESTION_TOOL.into(), input, ..PendingCall::default() };
        let ask = read(&rows(screen)).unwrap().about(vec![call], &[]);
        assert_eq!(ask.question, "Which branch?");
        assert_eq!(
            (ask.options[0].label.as_str(), ask.options[0].description.as_str()),
            ("main", "What people use today")
        );
        assert_eq!(ask.options[1].label, "next");
        assert_eq!(roles(&ask), [Role::Other, Role::Other, Role::Write, Role::Other]);
    }
}
