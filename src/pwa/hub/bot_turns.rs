use super::*;
use crate::botrun::{self, Answer, Turn};
use crate::bots::{Asking, Autonomy};
use crate::groupchat::{self, BotRef, Status as GroupStatus};
use crate::groups;

const ASK_KEYS: u64 = 1_000_000;
const TURN_POLL: Duration = Duration::from_millis(200);
const STALE_AFTER_MS: u64 = botrun::STALE_AFTER_MS;
const INTERRUPTED: &str = botrun::INTERRUPTED;
const DENIED: &str = "You denied what it asked to do.";
const APPROVED: &str = "Approved.";
const WAITING_HEADER: &str = "Waiting for your approval to:";
pub(super) const FLOW_STOPPED: &str = "the flow that ran it stopped";
const NOT_WAITING_NOW: &str = "the bot is not waiting for an approval";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(super) enum TurnKind {
    Run,
    Chat,
    Group,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Purpose {
    Run { at: u64 },
    Chat,
    Group { group: u64, turn: u64 },
}

impl Purpose {
    fn kind(self) -> TurnKind {
        match self {
            Purpose::Run { .. } => TurnKind::Run,
            Purpose::Chat => TurnKind::Chat,
            Purpose::Group { .. } => TurnKind::Group,
        }
    }
}

pub(crate) fn ask_key(asking: &Asking) -> AgentId {
    AgentId::MAX - u32::try_from(asking.at % ASK_KEYS).unwrap_or_default()
}

fn asking_of(bot: &Bot, answer: &Answer, at: u64, chat: bool) -> Option<Asking> {
    let session = answer.session.clone()?;
    if bot.agent != AgentKind::Claude || answer.denied.is_empty() {
        return None;
    }
    let asked = match bot.effective_autonomy() {
        Autonomy::AskBefore => answer.denied.clone(),
        Autonomy::FolderOnly => answer
            .denied
            .iter()
            .filter(|denial| {
                crate::connectors::deliver::claude_tool_connector(&denial.tool)
                    .is_some_and(|id| bot.connectors.iter().any(|enabled| enabled == id))
            })
            .cloned()
            .collect(),
        Autonomy::FullAccess => return None,
    };
    (!asked.is_empty()).then_some(Asking { at, chat, session, asked, folder: Some(bot.folder.clone()) })
}

fn with_request(text: &str, asking: Option<&Asking>) -> String {
    match asking {
        Some(asking) => format!("{}\n\n{WAITING_HEADER}\n{}", text.trim(), asking.request()).trim().to_string(),
        None => text.to_string(),
    }
}

fn summary(text: &str) -> String {
    text.trim().chars().take(bots::MAX_SUMMARY_CHARS).collect()
}

impl Hub {
    pub(crate) fn waiting_on(&self, bot: &Bot) -> Option<AgentId> {
        bot.asking.as_ref().map(ask_key).or_else(|| self.waiting_agent(bot))
    }

    pub(crate) fn bot_request(&self, id: u64, agent: AgentId) -> String {
        match self.bots().find(id).and_then(|bot| bot.asking.clone()) {
            Some(asking) => asking.request(),
            None => self.pending_request(agent),
        }
    }

    pub(super) fn turn_busy(&self, id: u64, kind: TurnKind) -> bool {
        self.inner().bot_turns.contains_key(&(id, kind))
    }

    fn begin_turn(&self, id: u64, kind: TurnKind) -> bool {
        let mut inner = self.inner();
        if inner.bot_turns.contains_key(&(id, kind)) {
            return false;
        }
        inner.bot_turns.insert((id, kind), 0);
        true
    }

    fn end_turn(&self, id: u64, kind: TurnKind) {
        self.inner().bot_turns.remove(&(id, kind));
    }

    pub(super) fn stop_bot_turns(&self, id: u64) {
        let pids: Vec<u32> = self
            .inner()
            .bot_turns
            .iter()
            .filter(|((bot, _), pid)| *bot == id && **pid != 0)
            .map(|(_, pid)| *pid)
            .collect();
        for pid in pids {
            launch::kill_process_group(pid);
        }
    }

    fn ask_bot(&self, bot: &Bot, turn: &Turn, kind: TurnKind) -> Result<Answer, String> {
        self.check_place(bot.agent, &bot.folder)?;
        let home = self.store.home();
        let launcher = self.launcher();
        let began = now_ms();
        let answer = botrun::run(launcher.config(), home, bot, turn, |pid| {
            self.inner().bot_turns.insert((bot.id, kind), pid);
        });
        let mut used = answer.clone().unwrap_or_default();
        if used.usage.is_empty() && turn.session.is_some() {
            if bot.agent == AgentKind::Claude {
                used.session = turn.session.clone();
            }
            used.usage = self.logged_usage(bot, used.session.as_deref(), began);
        }
        let spent = botrun::spent(&used, now_ms());
        if !spent.is_empty() {
            let who = spend::Who {
                agent: 0,
                name: bot.name.clone(),
                kind: bot.agent,
                bot: Some(bot.id.to_string()),
                routine: None,
                project: project_label(std::path::Path::new(&bot.folder)),
                device: self.host.clone(),
            };
            let _ = spend::record(home, &who, &spent);
        }
        answer
    }

    fn logged_usage(&self, bot: &Bot, session: Option<&str>, since: u64) -> Vec<(String, tokens::Counts)> {
        let Some(session) = session else { return Vec::new() };
        let mut read = Tokens::default();
        self.read_turn(bot.agent, std::path::Path::new(&bot.folder), session, since, &mut read);
        read.model_uses().into_iter().map(|used| (used.model, used.counts)).collect()
    }

    pub(super) fn read_turn(
        &self,
        kind: AgentKind,
        cwd: &std::path::Path,
        session: &str,
        since: u64,
        read: &mut Tokens,
    ) {
        let (claude, codex) = {
            let scanners = lock(&self.scanners);
            (scanners.claude_home.clone(), scanners.codex_home.clone())
        };
        let path = tokens::known_file(read, session)
            .or_else(|| tokens::locate(kind, cwd, session, since, claude.as_deref(), codex.as_deref()));
        if let Some(path) = path {
            while read.advance(kind, &path, now_ms()) {}
        }
    }

    pub(super) fn spawn_bot_turn(self: &Arc<Self>, bot: Bot, turn: Turn, purpose: Purpose) -> Result<(), String> {
        let kind = purpose.kind();
        if !self.begin_turn(bot.id, kind) {
            return Err(botchat::STILL_ANSWERING.to_string());
        }
        let hub = Arc::clone(self);
        crate::pwa::actions::spawn("octo-bot-turn", move || {
            let answer = hub.ask_bot(&bot, &turn, kind);
            hub.end_turn(bot.id, kind);
            hub.finish_turn(&bot, purpose, answer);
            hub.nudge();
        });
        Ok(())
    }

    pub(super) fn run_bot_turn(self: &Arc<Self>, bot: &Bot, at: u64, turn: &Turn) -> (Tone, String) {
        if !self.begin_turn(bot.id, TurnKind::Run) {
            return (Tone::Warn, botchat::STILL_ANSWERING.to_string());
        }
        let answer = self.ask_bot(bot, turn, TurnKind::Run);
        self.end_turn(bot.id, TurnKind::Run);
        let told = match &answer {
            Ok(answer) if asking_of(bot, answer, at, false).is_some() => {
                (Tone::Info, format!("{} is waiting for your approval", bot.name))
            }
            Ok(answer) => (Tone::Success, format!("{} finished: {}", bot.name, summary(&answer.text))),
            Err(problem) => (Tone::Error, format!("{}: {problem}", bot.name)),
        };
        self.finish_turn(bot, Purpose::Run { at }, answer);
        told
    }

    pub(crate) fn await_bot_turns(&self, limit: Duration) {
        let deadline = Instant::now() + limit;
        while !self.inner().bot_turns.is_empty() && Instant::now() < deadline {
            thread::sleep(TURN_POLL);
        }
    }

    pub(super) fn finish_turn(self: &Arc<Self>, bot: &Bot, purpose: Purpose, answer: Result<Answer, String>) {
        let home = self.store.home();
        let now = now_ms();
        match purpose {
            Purpose::Run { at } => {
                let report = match answer {
                    Ok(answer) => {
                        let asking = asking_of(bot, &answer, at, false);
                        let text = with_request(&answer.text, asking.as_ref());
                        match asking {
                            Some(asking) => {
                                let _ = bots::set_asking(home, bot.id, Some(asking));
                                push::tell(home, push::About::Bot(bot.id), &format!("{} is waiting for you", bot.name));
                            }
                            None => {
                                let outcome = Outcome {
                                    result: RunResult::Done,
                                    note: String::new(),
                                    summary: summary(&answer.text),
                                    cost: answer.cost,
                                    unpriced: false,
                                };
                                let _ = bots::conclude(home, bot.id, at, &outcome);
                            }
                        }
                        (text, ChatStatus::Done, answer.cost)
                    }
                    Err(_) if self.stopped_by_flow(bot.id, at) => {
                        let outcome = Outcome {
                            result: RunResult::Done,
                            note: FLOW_STOPPED.to_string(),
                            summary: String::new(),
                            cost: None,
                            unpriced: false,
                        };
                        let _ = bots::conclude(home, bot.id, at, &outcome);
                        (FLOW_STOPPED.to_string(), ChatStatus::Done, None)
                    }
                    Err(problem) => {
                        let _ = bots::fail(home, bot.id, at, &problem);
                        (problem, ChatStatus::Failed, None)
                    }
                };
                let _ = botchat::edit(home, bot.id, |chat| {
                    chat.report(&report.0, report.1, report.2, now);
                    Ok(())
                });
                self.raise_routine_alerts();
            }
            Purpose::Chat => {
                let (text, status, cost) = match answer {
                    Ok(answer) => {
                        let asking = asking_of(bot, &answer, now, true);
                        let text = with_request(&answer.text, asking.as_ref());
                        if let Some(asking) = asking {
                            let _ = bots::set_asking(home, bot.id, Some(asking));
                            push::tell(home, push::About::Bot(bot.id), &format!("{} is waiting for you", bot.name));
                        }
                        let text = if text.trim().is_empty() { botchat::NO_ANSWER.to_string() } else { text };
                        (text, ChatStatus::Done, answer.cost)
                    }
                    Err(problem) => (problem, ChatStatus::Failed, None),
                };
                let _ = botchat::edit(home, bot.id, |chat| Ok(chat.answer(&text, status, cost, now)));
                self.unmark_chatting(bot.id);
            }
            Purpose::Group { group, turn } => {
                let (text, status, cost, handoffs) = match answer {
                    Ok(answer) => {
                        let handoffs = groups::load(home)
                            .find(group)
                            .map(|found| Self::handoffs_in(&answer.text, found, &self.bots()))
                            .unwrap_or_default();
                        (answer.text, GroupStatus::Done, answer.cost, handoffs)
                    }
                    Err(problem) => (problem, GroupStatus::Failed, None, Vec::<BotRef>::new()),
                };
                self.close_group_turn(group, turn, &text, status, cost, &handoffs);
                self.broadcast_group_chat(group);
                return;
            }
        }
        self.broadcast_bot_chat(bot.id);
    }

    pub(super) fn answer_asking(self: &Arc<Self>, bot: &Bot, allow: bool) -> Result<(), String> {
        let home = self.store.home();
        let asking = bots::set_asking(home, bot.id, None)?.ok_or(NOT_WAITING_NOW)?;
        let now = now_ms();
        if !allow {
            if !asking.chat {
                let outcome = Outcome {
                    result: RunResult::Done,
                    note: DENIED.to_string(),
                    summary: String::new(),
                    cost: None,
                    unpriced: false,
                };
                let _ = bots::conclude(home, bot.id, asking.at, &outcome);
            }
            let _ = botchat::edit(home, bot.id, |chat| {
                chat.report(DENIED, ChatStatus::Done, None, now);
                Ok(())
            });
            self.broadcast_bot_chat(bot.id);
            self.nudge();
            return Ok(());
        }
        let turn = Turn {
            prompt: botrun::approved(&asking.asked),
            resume: Some(asking.session.clone()),
            allowed: asking.asked.iter().map(|asked| asked.tool.clone()).collect(),
            session: None,
        };
        let purpose = if asking.chat {
            botchat::edit(home, bot.id, |chat| chat.say(APPROVED, now))?;
            self.mark_chatting(bot.id);
            Purpose::Chat
        } else {
            Purpose::Run { at: asking.at }
        };
        let mut bot = bot.clone();
        if let Some(folder) = &asking.folder {
            bot.folder = folder.clone();
        }
        let started = self.spawn_bot_turn(bot.clone(), turn, purpose);
        if let Err(problem) = &started {
            let _ = bots::set_asking(home, bot.id, Some(asking));
            if purpose == Purpose::Chat {
                let _ = botchat::edit(home, bot.id, |chat| Ok(chat.answer(problem, ChatStatus::Failed, None, now)));
            }
        }
        self.broadcast_bot_chat(bot.id);
        started
    }

    pub(super) fn headless_chat_settled(&self, id: u64, started: u64) -> Option<bool> {
        if self.turn_busy(id, TurnKind::Chat) {
            return Some(true);
        }
        if now_ms().saturating_sub(started) <= STALE_AFTER_MS {
            return Some(true);
        }
        let home = self.store.home();
        let _ = botchat::edit(home, id, |chat| Ok(chat.answer(INTERRUPTED, ChatStatus::Failed, None, now_ms())));
        self.unmark_chatting(id);
        self.broadcast_bot_chat(id);
        Some(false)
    }

    pub(super) fn headless_group_settled(&self, group: u64, turn: &groupchat::Message, bot: u64) -> bool {
        if self.turn_busy(bot, TurnKind::Group) || now_ms().saturating_sub(turn.at) <= STALE_AFTER_MS {
            return false;
        }
        self.close_group_turn(group, turn.id, INTERRUPTED, GroupStatus::Failed, None, &[])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bots::{Asked, Draft};

    fn bot(kind: AgentKind, autonomy: Autonomy) -> Bot {
        let mut draft = Draft::new("n", "i", AgentKind::Claude, "/w");
        draft.autonomy = autonomy;
        let mut all = Bots::default();
        let id = all.add(&draft, 1, &|_| 0).unwrap();
        let mut bot = all.find(id).unwrap().clone();
        bot.agent = kind;
        bot
    }

    fn answer(denied: &[&str]) -> Answer {
        Answer {
            text: "I need to write a file.".into(),
            session: Some("67411035-46b8-49b7-842b-4863417d63f0".into()),
            denied: denied.iter().map(|tool| Asked { tool: (*tool).into(), detail: "a.txt".into() }).collect(),
            ..Answer::default()
        }
    }

    #[test]
    fn ask_before_requires_a_claude_session_and_a_denied_tool() {
        let asking = asking_of(&bot(AgentKind::Claude, Autonomy::AskBefore), &answer(&["Write"]), 5, true).unwrap();
        assert_eq!((asking.at, asking.chat, asking.asked.len()), (5, true, 1));
        assert!(asking_of(&bot(AgentKind::Claude, Autonomy::AskBefore), &answer(&[]), 5, true).is_none());
        assert!(asking_of(&bot(AgentKind::Claude, Autonomy::FolderOnly), &answer(&["Write"]), 5, true).is_none());
        assert!(asking_of(&bot(AgentKind::Codex, Autonomy::AskBefore), &answer(&["Write"]), 5, true).is_none());
        let sessionless = Answer { session: None, ..answer(&["Write"]) };
        assert!(asking_of(&bot(AgentKind::Claude, Autonomy::AskBefore), &sessionless, 5, true).is_none());
    }

    #[test]
    fn folder_only_asks_only_for_tools_of_enabled_connectors_in_runs_and_chat() {
        let mut bot = bot(AgentKind::Claude, Autonomy::FolderOnly);
        let post = "mcp__octo-x__create_posts";
        let denied = answer(&["Bash", "mcp__octo-xyz__create_posts", "mcp__octo-x__", post]);
        assert!(asking_of(&bot, &denied, 5, false).is_none());
        bot.connectors.push("x".into());
        for chat in [false, true] {
            let asking = asking_of(&bot, &denied, 5, chat).unwrap();
            assert_eq!(asking.asked, answer(&[post]).denied);
            assert_eq!((asking.chat, Some(asking.session)), (chat, denied.session.clone()));
        }
        bot.autonomy = Autonomy::FullAccess;
        assert!(asking_of(&bot, &denied, 5, false).is_none());
    }

    #[test]
    fn the_chat_shows_what_the_bot_waits_for_and_the_key_stays_out_of_real_agent_ids() {
        let asking =
            asking_of(&bot(AgentKind::Claude, Autonomy::AskBefore), &answer(&["Write"]), 1_765_000_123_456, true);
        let text = with_request("I need to write a file.", asking.as_ref());
        assert_eq!(text, "I need to write a file.\n\nWaiting for your approval to:\nWrite: a.txt");
        assert_eq!(with_request("plain", None), "plain");
        let key = ask_key(asking.as_ref().unwrap());
        assert!(key > AgentId::MAX - ASK_KEYS as u32, "{key}");
        assert_eq!(summary(&"x".repeat(5_000)).chars().count(), bots::MAX_SUMMARY_CHARS);
    }
}
