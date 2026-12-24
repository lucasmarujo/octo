use std::path::PathBuf;
use std::sync::Arc;
use std::sync::mpsc::Sender;
use std::thread;
use std::time::{Duration, Instant};

use crate::ask::{self, Ask, Mode, Role};
use crate::chat;
use crate::client;
use crate::holder::detect::{self, ClaudeMenu};
use crate::model::{AgentId, AgentKind, AgentState};
use crate::orchestrator::runner::{self, Answered};
use crate::protocol::ClientMsg;
use crate::pwa::actions::{notice, spawn};
use crate::pwa::hub::{Event, Hub};
use crate::pwa::protocol::{BridgeMsg, SubagentView, Tone};
use crate::subagents::Parent;
use crate::termfmt;
use crate::util::now_ms;

const MENU_CHANGES: Duration = Duration::from_secs(4);
const MENU_POLL: Duration = Duration::from_millis(150);
const MODE_SETTLES: Duration = Duration::from_millis(300);
const ENTER: &str = "Enter";
const ESCAPE: &[u8] = b"\x1b";
const NEXT_MODE: &[u8] = b"\x1b[Z";
const NO_MODE: &str = "only a Claude agent that is not showing a menu can change its permission mode";
const GONE: &str = "that agent is not running";
const CHANGED: &str = "the question changed; read it again before you answer";
const NO_OPTION: &str = "that option is not in the menu";
const NO_ANSWER: &str = "choose an option or write what to do instead";
const NO_WRITING: &str = "this menu takes no text; answer it in the terminal";
const NOT_CHOSEN: &str = "the menu did not take the answer; answer it in the terminal";
const STILL_ASKING: &str = "the menu is still open, so your text was not typed; answer it in the terminal";
const ANSWERING: &str = "another answer to this agent is still on its way";
const NOT_WORKING: &str = "that agent is not working right now";
const NO_SUBAGENT: &str = "that subagent has no conversation to show";

fn respond(reply: &Sender<Event>, message: BridgeMsg) {
    let _ = reply.send(Event::Reply(message));
}

pub fn chat(hub: &Arc<Hub>, agent: AgentId, known: Option<String>, from: u64, reply: &Sender<Event>) {
    let (hub, reply) = (Arc::clone(hub), reply.clone());
    spawn("orkai-pwa-chat", move || {
        if hub.record(agent).is_none() {
            return;
        }
        let parent = hub.conversation_parent(agent);
        let message = match parent.and_then(|parent| hub.reading(|watcher| watcher.conversation(&parent))) {
            Some((session, transcript)) => {
                let from = if known.as_deref() == Some(session.as_str()) { from } else { 0 };
                let page = chat::read(&transcript.path, transcript.log, from);
                BridgeMsg::Chat {
                    agent,
                    session: Some(session),
                    start: Some(page.start),
                    next: page.next,
                    reset: page.reset,
                    items: page.items,
                }
            }
            None => BridgeMsg::Chat { agent, session: None, start: None, next: 0, reset: true, items: Vec::new() },
        };
        respond(&reply, message);
    });
}

pub fn earlier(
    hub: &Arc<Hub>,
    agent: AgentId,
    session: String,
    subagent: Option<String>,
    before: u64,
    reply: &Sender<Event>,
) {
    let (hub, reply) = (Arc::clone(hub), reply.clone());
    spawn("orkai-pwa-chat", move || {
        if hub.record(agent).is_none() {
            return;
        }
        let transcript = hub.conversation_parent(agent).and_then(|parent| {
            hub.reading(|watcher| match &subagent {
                Some(subagent) => watcher.transcript(&parent, subagent),
                None => watcher.conversation(&parent).filter(|(now, _)| *now == session).map(|(_, found)| found),
            })
        });
        let page = transcript
            .map(|transcript| chat::read_before(&transcript.path, transcript.log, before))
            .unwrap_or_default();
        respond(
            &reply,
            BridgeMsg::ChatBefore { agent, session, subagent, before, start: page.start, items: page.items },
        );
    });
}

pub fn subagents(hub: &Arc<Hub>, agent: AgentId, reply: &Sender<Event>) {
    let (hub, reply) = (Arc::clone(hub), reply.clone());
    spawn("orkai-pwa-subagents", move || {
        if hub.record(agent).is_none() {
            return;
        }
        let parent = hub.conversation_parent(agent);
        let found = parent.map(|parent| hub.reading(|watcher| watcher.history(&parent, now_ms()))).unwrap_or_default();
        respond(&reply, BridgeMsg::Subagents { agent, subagents: found.iter().map(SubagentView::of).collect() });
    });
}

pub fn subagent_chat(hub: &Arc<Hub>, agent: AgentId, subagent: String, from: u64, reply: &Sender<Event>) {
    let (hub, reply) = (Arc::clone(hub), reply.clone());
    spawn("orkai-pwa-subagent", move || {
        let found = hub.conversation_parent(agent).and_then(|parent| {
            hub.reading(|watcher| {
                let transcript = watcher.transcript(&parent, &subagent)?;
                let steps = watcher.steps(&transcript);
                Some((transcript, steps))
            })
        });
        let Some((transcript, steps)) = found else { return notice(&reply, Tone::Warn, NO_SUBAGENT) };
        let page = chat::read(&transcript.path, transcript.log, from);
        respond(
            &reply,
            BridgeMsg::SubagentChat {
                agent,
                subagent,
                start: page.start,
                next: page.next,
                reset: page.reset,
                steps,
                items: page.items,
            },
        );
    });
}

struct Shown {
    mode: Option<Mode>,
    ask: Option<Ask>,
    menu: bool,
    rows: Vec<String>,
}

fn rows_of(hub: &Hub, agent: AgentId) -> Option<Vec<String>> {
    let runtime = hub.store().read_runtime(agent).ok().flatten()?;
    let snapshot = client::peek(&runtime).ok()?;
    let mut parser = vt100::Parser::new(snapshot.size.rows, snapshot.size.cols, 0);
    parser.process(&snapshot.data);
    let text = termfmt::screen_tail(parser.screen(), usize::from(snapshot.size.rows));
    let mut rows: Vec<String> = text.lines().map(|row| row.trim_end().to_string()).collect();
    while rows.last().is_some_and(String::is_empty) {
        rows.pop();
    }
    Some(rows)
}

pub fn menu_on(kind: AgentKind, paused: bool, rows: &[String]) -> (Option<Ask>, bool) {
    let menu = match kind {
        AgentKind::Claude => detect::claude_menu(&rows.join("\n")) != ClaudeMenu::Closed,
        _ => paused,
    };
    (if menu { ask::read(rows) } else { None }, menu)
}

fn look(hub: &Hub, agent: AgentId) -> Option<Shown> {
    let status = hub.live_status(agent)?;
    let kind = status.running_kind(hub.record(agent)?.kind);
    let rows = rows_of(hub, agent)?;
    let (ask, menu) = menu_on(kind, status.state == AgentState::Paused, &rows);
    let mode = if kind == AgentKind::Claude && !menu { ask::claude_mode(&rows) } else { None };
    Some(Shown { mode, ask, menu, rows })
}

fn log_of(hub: &Hub, parent: &Parent) -> Option<PathBuf> {
    if parent.kind != AgentKind::Claude {
        return None;
    }
    hub.reading(|watcher| watcher.conversation(parent)).map(|(_, transcript)| transcript.path)
}

pub fn ask(hub: &Arc<Hub>, agent: AgentId, reply: &Sender<Event>) {
    let (hub, reply) = (Arc::clone(hub), reply.clone());
    spawn("orkai-pwa-ask", move || {
        let Some(Shown { mode, ask, menu, rows }) = look(&hub, agent) else {
            return respond(&reply, BridgeMsg::Ask { agent, ask: None, menu: false, mode: None });
        };
        let ask = ask.map(|ask| {
            let log = hub.conversation_parent(agent).and_then(|parent| log_of(&hub, &parent));
            ask.about(log.map(|path| chat::pending_calls(&path)).unwrap_or_default(), &rows)
        });
        respond(&reply, BridgeMsg::Ask { agent, ask, menu, mode });
    });
}

pub fn answer_ask(
    hub: &Arc<Hub>,
    agent: AgentId,
    asked: String,
    option: Option<String>,
    text: Option<String>,
    reply: &Sender<Event>,
) {
    let (worker, answers) = (Arc::clone(hub), reply.clone());
    hub.jobs().run("orkai-pwa-answer", reply, move || {
        let Some(_claim) = worker.claim_answer(agent) else { return notice(&answers, Tone::Warn, ANSWERING) };
        if let Err(problem) = give(&worker, agent, &asked, option, text) {
            notice(&answers, Tone::Warn, problem);
        }
    });
}

fn give(
    hub: &Arc<Hub>,
    agent: AgentId,
    asked: &str,
    option: Option<String>,
    text: Option<String>,
) -> Result<(), String> {
    let text = text.map(|text| text.trim().to_string()).filter(|text| !text.is_empty());
    let Shown { ask, rows, .. } = look(hub, agent).ok_or(GONE)?;
    let shown = ask.filter(|ask| ask.id == asked).ok_or(CHANGED)?;
    let role_key =
        |role: Role| shown.options.iter().find(|option| option.role == role).map(|option| option.key.clone());
    let (key, writes) = match (&option, &text) {
        (Some(key), text) => {
            let chosen = shown.option(key).ok_or(NO_OPTION)?;
            (chosen.key.clone(), text.is_some() && chosen.role == Role::Write)
        }
        (None, Some(_)) => match role_key(Role::Write) {
            Some(key) => (key, true),
            None => (role_key(Role::Deny).ok_or(NO_WRITING)?, false),
        },
        (None, None) => return Err(NO_ANSWER.to_string()),
    };
    press(hub, agent, &key)?;
    if ask::waits_for_enter(&rows) {
        match pointed(hub, agent, asked, &key) {
            Some(true) => press(hub, agent, ENTER)?,
            Some(false) => return Err(NOT_CHOSEN.to_string()),
            None => {}
        }
    }
    let gone = writes || settled(hub, agent, asked);
    let Some(text) = text else { return Ok(()) };
    if !gone {
        return Err(STILL_ASKING.to_string());
    }
    if writes {
        thread::sleep(MENU_POLL);
    }
    let view = hub.agent_view(agent).ok_or(GONE)?;
    runner::type_message(hub, &view, &text).map_err(|err| err.to_string())
}

fn press(hub: &Hub, agent: AgentId, key: &str) -> Result<(), String> {
    match runner::press(hub, agent, &[key.to_string()]) {
        Answered::Sent => Ok(()),
        Answered::Stale => Err(CHANGED.to_string()),
        Answered::Gone => Err(GONE.to_string()),
        Answered::Failed(problem) => Err(problem),
    }
}

fn pointed(hub: &Hub, agent: AgentId, asked: &str, key: &str) -> Option<bool> {
    let until = Instant::now() + MENU_CHANGES;
    loop {
        thread::sleep(MENU_POLL);
        let shown = look(hub, agent)?;
        shown.ask.filter(|ask| ask.id == asked)?;
        if ask::points_at(&shown.rows, key) {
            return Some(true);
        }
        if Instant::now() >= until {
            return Some(false);
        }
    }
}

fn settled(hub: &Hub, agent: AgentId, asked: &str) -> bool {
    let until = Instant::now() + MENU_CHANGES;
    loop {
        thread::sleep(MENU_POLL);
        match look(hub, agent) {
            Some(shown) if !shown.menu => return true,
            Some(Shown { ask: Some(ask), .. }) if ask.id != asked => return false,
            None => return false,
            _ if Instant::now() >= until => return false,
            _ => {}
        }
    }
}

pub fn next_mode(hub: &Arc<Hub>, agent: AgentId, reply: &Sender<Event>) {
    let (hub, reply) = (Arc::clone(hub), reply.clone());
    spawn("orkai-pwa-mode", move || {
        if look(&hub, agent).and_then(|shown| shown.mode).is_none() {
            return notice(&reply, Tone::Warn, NO_MODE);
        }
        if let Err(err) = hub.send(agent, &ClientMsg::Input(NEXT_MODE.to_vec())) {
            return notice(&reply, Tone::Error, err.to_string());
        }
        thread::sleep(MODE_SETTLES);
    });
}

pub fn interrupt(hub: &Hub, agent: AgentId, reply: &Sender<Event>) {
    if hub.state(agent) != Some(AgentState::Working) {
        return notice(reply, Tone::Info, NOT_WORKING);
    }
    if let Err(err) = hub.send(agent, &ClientMsg::Input(ESCAPE.to_vec())) {
        notice(reply, Tone::Error, err.to_string());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(screen: &str) -> Vec<String> {
        screen.lines().map(str::to_string).collect()
    }

    #[test]
    fn a_menu_without_numbers_is_still_noticed_so_the_app_can_offer_the_terminal() {
        let picker = rows("────────\n Select a session\n   first\n   second\n Enter to select · Esc to cancel");
        let (ask, menu) = menu_on(AgentKind::Claude, false, &picker);
        assert_eq!((ask, menu), (None, true));
        let (ask, menu) = menu_on(AgentKind::Codex, true, &rows("Working on it"));
        assert_eq!((ask, menu), (None, true), "a paused agent waits for something the chat cannot show");
    }

    #[test]
    fn a_numbered_answer_of_the_agent_is_not_a_menu() {
        let said = rows("● Two ways:\n  1. Keep it\n  2. Drop it\n────────\n❯ \n────────\n  ? for shortcuts");
        let (ask, menu) = menu_on(AgentKind::Claude, false, &said);
        assert_eq!((ask, menu), (None, false));
        assert_eq!(menu_on(AgentKind::Codex, false, &said), (None, false));
    }
}
