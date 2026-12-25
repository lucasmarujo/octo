use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use super::*;
use crate::bots::Autonomy;
use crate::chat::ChatItem;
use crate::cli::DEFAULT_SIZE;
use crate::flows::{self, Flows, Run as FlowRun, RunState, Step, StepState, What, Work, progress};
use crate::holder::gate;
use crate::model::{BotAccess, ModelChoice, NewAgent};
use crate::mute::Channel;
use crate::orchestrator::runner;
use crate::pwa::actions;
use crate::util::new_uuid_v4;
use crate::worktree;

const TICK_EVERY: Duration = Duration::from_secs(1);
const PRICE_EVERY: Duration = Duration::from_secs(10);
const POLL: Duration = Duration::from_millis(200);
const CHECK_STOPPED_EVERY: Duration = Duration::from_secs(2);
const MAX_LOG_BYTES: u64 = 64 * 1024 * 1024;
const TAIL_BYTES: u64 = 16 * 1024;
const TAIL_LINES: usize = 60;
const SAVE_TRIES: usize = 3;
const MAX_NAME_PART: usize = 24;
const PLACE: u32 = 0;

pub(crate) const FLOW_CLOSED: &str = "Octo closed while this step was running";
pub(crate) const FLOW_AGENT_STOPPED: &str = "the agent stopped before it finished";
const FLOW_CUT_SHORT: &str = "you interrupted the agent in the middle of this step";
const NEVER_STARTED: &str = "the agent did not start its work";
const BOT_GONE: &str = "the bot of this step no longer exists";
const NO_ANSWER: &str = "the agent finished without an answer";

type Key = (u64, u64, u32);

#[derive(Default)]
pub(super) struct FlowEngine {
    held: Option<relay::Presence>,
    at: Option<Instant>,
    ticking: bool,
    busy: HashMap<Key, Option<u64>>,
    priced: HashMap<Key, Instant>,
    meters: HashMap<Key, Meter>,
    flows: Flows,
    stamp: Option<routines::Stamp>,
    runs: HashMap<u64, (routines::Stamp, Option<FlowRun>)>,
}

impl FlowEngine {
    fn refresh(&mut self, home: &Home) {
        let stamp = flows::stamp(&flows::path(home));
        if self.stamp != Some(stamp) {
            self.stamp = Some(stamp);
            self.flows = flows::load(home);
        }
        self.runs.retain(|id, _| self.flows.find(*id).is_some());
        for flow in self.flows.all() {
            let stamp = flows::stamp(&flows::runs_path(home, flow.id));
            if self.runs.get(&flow.id).is_none_or(|(known, _)| *known != stamp) {
                self.runs.insert(flow.id, (stamp, flows::runs(home, flow.id).into_iter().next()));
            }
        }
    }

    fn active(&self) -> Vec<FlowRun> {
        self.runs.values().filter_map(|(_, run)| run.as_ref().filter(|run| run.active()).cloned()).collect()
    }
}

struct Meter {
    session: String,
    cwd: PathBuf,
    since: u64,
    read: Tokens,
}

struct Ticking(Arc<Hub>);

impl Drop for Ticking {
    fn drop(&mut self) {
        lock(&self.0.flows).ticking = false;
    }
}

struct Busy {
    hub: Arc<Hub>,
    key: Key,
}

impl Drop for Busy {
    fn drop(&mut self) {
        lock(&self.hub.flows).busy.remove(&self.key);
        self.hub.nudge();
    }
}

enum Turn {
    Waiting,
    Answered,
    Moved(AgentId),
    Stopped(&'static str),
}

fn slug(name: &str) -> String {
    let mut slug = String::new();
    for c in name.chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() {
            slug.push(c);
        } else if !slug.is_empty() && !slug.ends_with('-') {
            slug.push('-');
        }
        if slug.chars().count() >= MAX_NAME_PART {
            break;
        }
    }
    let slug = slug.trim_matches('-');
    if slug.is_empty() { "flow".to_string() } else { slug.to_string() }
}

fn agent_name(flow: &str, run: u64, step: &Step) -> String {
    format!("{} {run}.{}.{}", slug(flow), step.block, step.tries)
}

fn tail(path: &Path) -> String {
    let read = || -> io::Result<String> {
        let mut file = File::open(path)?;
        let len = file.metadata()?.len();
        file.seek(SeekFrom::Start(len.saturating_sub(TAIL_BYTES)))?;
        let mut bytes = Vec::new();
        file.take(TAIL_BYTES).read_to_end(&mut bytes)?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    };
    let text = without_colors(&read().unwrap_or_default());
    let lines: Vec<&str> = text.lines().filter(|line| !line.trim().is_empty()).collect();
    let mut kept: String = lines[lines.len().saturating_sub(TAIL_LINES)..].join("\n");
    let excess = kept.chars().count().saturating_sub(flows::MAX_SAID_CHARS);
    if excess > 0 {
        kept = kept.chars().skip(excess).collect();
    }
    kept
}

fn without_colors(text: &str) -> String {
    let mut plain = String::with_capacity(text.len());
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c != '\u{1b}' {
            if c == '\n' || c == '\t' || !c.is_control() {
                plain.push(c);
            }
            continue;
        }
        if chars.next() == Some('[') {
            chars.by_ref().find(|c| ('@'..='~').contains(c));
        }
    }
    plain
}

fn last_words(items: &[ChatItem]) -> String {
    let start = items.iter().rposition(|item| matches!(item, ChatItem::User { .. })).map_or(0, |at| at + 1);
    let said: Vec<&str> = items[start..]
        .iter()
        .filter_map(|item| match item {
            ChatItem::Text { text, .. } => Some(text.as_str()),
            _ => None,
        })
        .collect();
    let whole = said.join("\n\n");
    let excess = whole.chars().count().saturating_sub(flows::MAX_SAID_CHARS);
    whole.chars().skip(excess).collect()
}

fn cut_short(items: &[ChatItem]) -> Option<&'static str> {
    match items.last() {
        Some(ChatItem::User { text, .. }) if chat::is_interruption(text) => Some(FLOW_CUT_SHORT),
        Some(ChatItem::User { .. }) | None => Some(NO_ANSWER),
        Some(ChatItem::Text { .. } | ChatItem::Step { .. } | ChatItem::Result { .. }) => None,
    }
}

fn ending(judges: bool, said: &str) -> (bool, String) {
    match (judges, progress::verdict(said)) {
        (false, _) | (true, Some(true)) => (true, String::new()),
        (true, Some(false)) => (false, String::new()),
        (true, None) => (false, progress::NO_VERDICT.to_string()),
    }
}

impl Hub {
    pub(crate) fn flows_now(&self) -> (Flows, HashMap<u64, FlowRun>) {
        let mut engine = lock(&self.flows);
        engine.refresh(self.store.home());
        let runs = engine.runs.iter().filter_map(|(id, (_, run))| run.clone().map(|run| (*id, run))).collect();
        (engine.flows.clone(), runs)
    }

    pub(super) fn run_flows(self: &Arc<Self>) {
        {
            let mut engine = lock(&self.flows);
            if engine.ticking || engine.at.is_some_and(|at| at.elapsed() < TICK_EVERY) {
                return;
            }
            engine.at = Some(Instant::now());
            if !self.drains_queues() {
                if engine.busy.is_empty() {
                    engine.held = None;
                }
                return;
            }
            engine.refresh(self.store.home());
            let wanted = engine.flows.any_due(now_ms()) || !engine.active().is_empty() || !engine.busy.is_empty();
            if !wanted {
                return;
            }
            if engine.held.is_none() {
                engine.held = flows::hold_engine(self.store.home()).ok();
            }
            if engine.held.is_none() {
                return;
            }
            engine.ticking = true;
        }
        let ticking = Ticking(Arc::clone(self));
        actions::spawn("octo-flows", move || ticking.0.tick_flows());
    }

    pub(super) fn tick_flows(self: &Arc<Self>) {
        let (home, now) = (self.store.home(), now_ms());
        let (due, active, busy) = {
            let mut engine = lock(&self.flows);
            engine.refresh(home);
            (engine.flows.any_due(now), engine.active(), engine.busy.clone())
        };
        for (key, bot) in busy.iter().filter_map(|(key, bot)| bot.map(|bot| (key, bot))) {
            if !active.iter().any(|run| (run.flow, run.id) == (key.0, key.1)) {
                self.stop_bot_turns(bot);
            }
        }
        for run in active {
            self.tick_flow(&run, &busy);
        }
        if due {
            let started = flows::edit(home, |flows| Ok(flows.take_due(now, &local_offset_ms))).unwrap_or_default();
            for id in started {
                let _ = flows::begin(home, id, "", true, now);
            }
            self.nudge();
        }
    }

    fn flow_job(
        self: &Arc<Self>,
        run: &FlowRun,
        block: u32,
        bot: Option<u64>,
        work: impl FnOnce(&Arc<Hub>, &FlowRun) + Send + 'static,
    ) {
        let key = (run.flow, run.id, block);
        lock(&self.flows).busy.insert(key, bot);
        let (busy, run) = (Busy { hub: Arc::clone(self), key }, run.clone());
        actions::spawn("octo-flow-step", move || work(&busy.hub, &run));
    }

    fn change_run<T>(&self, run: &FlowRun, change: impl Fn(&mut FlowRun) -> Option<T>) -> Option<T> {
        for _ in 0..SAVE_TRIES {
            let made = flows::edit_run(self.store.home(), run.flow, |current| {
                Ok(if current.id == run.id { change(current) } else { None })
            });
            match made {
                Ok(made) => return made,
                Err(problem) if problem == flows::NO_RUN => return None,
                Err(_) => thread::sleep(POLL),
            }
        }
        None
    }

    fn change_step(&self, run: &FlowRun, block: u32, change: impl Fn(&mut FlowRun, u64)) -> bool {
        let at = run.step(block).and_then(|step| step.at);
        self.change_run(run, |current| {
            let same = current.step(block).is_some_and(|step| step.at == at && step.state.active());
            same.then(|| change(current, now_ms()))
        })
        .is_some()
    }

    fn close_step(&self, run: &FlowRun, block: u32, passed: bool, note: &str, said: &str) -> bool {
        self.change_step(run, block, |current, now| progress::conclude(current, block, passed, note, said, now))
    }

    fn pause_step(&self, run: &FlowRun, block: u32, note: &str) {
        if self.change_step(run, block, |current, now| progress::interrupt(current, block, note, now)) {
            self.tell_flow(run, "needs you to go on");
        }
    }

    fn tell_flow(&self, run: &FlowRun, what: &str) {
        let name = self.flow_name(run.flow);
        push::tell(self.store.home(), push::About::Flow(run.flow), &format!("{name} {what}"));
        self.nudge();
    }

    fn flow_name(&self, id: u64) -> String {
        lock(&self.flows).flows.find(id).map(|flow| flow.draft.name.clone()).unwrap_or_default()
    }

    fn tick_flow(self: &Arc<Self>, run: &FlowRun, busy: &HashMap<Key, Option<u64>>) {
        let is_busy = |block: u32| busy.contains_key(&(run.flow, run.id, block));
        if run.cwd.is_none() {
            if !is_busy(PLACE) {
                self.flow_job(run, PLACE, None, |hub, run| hub.open_place(run));
            }
            return;
        }
        for step in run.steps.iter().filter(|step| matches!(step.state, StepState::Starting | StepState::Running)) {
            self.meter_bot(run, step);
            if !is_busy(step.block) {
                self.follow_step(run, step);
            }
        }
        let now = now_ms();
        let bots = self.bots();
        let moved = self.change_run(run, |current| {
            progress::price(current);
            let before = current.clone();
            let mut ready = progress::advance(current, now);
            ready.retain(|block| {
                if !Self::may_start(current, *block, &bots) {
                    return false;
                }
                progress::starting(current, *block, now);
                if current.plan.block(*block).is_some_and(|block| matches!(block.work, Work::You { .. })) {
                    if let Some(step) = current.step_mut(*block) {
                        step.state = StepState::Waiting;
                    }
                    current.tell(now, What::Asked, Some(*block), "");
                }
                true
            });
            Some((before, current.clone(), ready))
        });
        let Some((before, current, ready)) = moved else { return };
        if !current.active() {
            self.close_flow(&before, &current);
            return;
        }
        for block in ready {
            self.start_step(&current, block);
        }
    }

    fn may_start(run: &FlowRun, block: u32, bots: &Bots) -> bool {
        let mut at_work = run
            .steps
            .iter()
            .filter(|step| step.state.active() && step.state != StepState::Waiting)
            .filter_map(|step| run.plan.block(step.block))
            .map(|block| &block.work);
        match run.plan.block(block).map(|block| &block.work) {
            Some(Work::You { .. }) => true,
            Some(Work::Merge) => at_work.next().is_none(),
            Some(Work::Bot { bot: wanted, .. }) => {
                bots.find(*wanted).is_none_or(|bot| !bot.running())
                    && !at_work.any(|work| match work {
                        Work::Merge => true,
                        Work::Bot { bot, .. } => bot == wanted,
                        _ => false,
                    })
            }
            Some(_) => !at_work.any(|work| matches!(work, Work::Merge)),
            None => false,
        }
    }

    fn open_place(&self, run: &FlowRun) {
        let source = actions::resolve_dir(&run.plan.folder);
        let made = if !source.is_dir() {
            Err(format!("{} is not a folder", source.display()))
        } else if run.plan.separate {
            let path = self.store.home().worktrees_dir().join(format!("flow-{}-{}", run.flow, now_ms()));
            let name = format!("{} {}", self.flow_name(run.flow), run.id);
            worktree::create_at(self.store.home(), path, &name, &source)
                .map(|(worktree, cwd)| (Some(worktree), cwd))
                .map_err(|err| err.to_string())
        } else {
            Ok((None, source))
        };
        match made {
            Ok((worktree, cwd)) => {
                let kept = self.change_run(run, |current| {
                    current.cwd = Some(cwd.clone());
                    current.worktree = worktree.clone();
                    Some(())
                });
                if let (None, Some(worktree)) = (kept, worktree) {
                    let _ = worktree::discard(self.store.home(), &worktree);
                }
            }
            Err(problem) => {
                let ended = self.change_run(run, |current| {
                    progress::finish(current, RunState::Failed, &problem, now_ms());
                    Some(())
                });
                if ended.is_some() {
                    self.tell_flow(run, "failed");
                }
            }
        }
    }

    fn start_step(self: &Arc<Self>, run: &FlowRun, block: u32) {
        let Some(work) = run.plan.block(block).map(|block| block.work.clone()) else { return };
        match work {
            Work::Agent { who, model, autonomy, .. } => self.flow_job(run, block, None, move |hub, run| {
                hub.start_flow_agent(run, block, who, model, autonomy);
            }),
            Work::Bot { bot, .. } => {
                self.flow_job(run, block, Some(bot), move |hub, run| hub.start_flow_bot(run, block, bot));
            }
            Work::Test { command } => {
                self.flow_job(run, block, None, move |hub, run| hub.run_flow_test(run, block, &command));
            }
            Work::Merge => self.flow_job(run, block, None, move |hub, run| hub.merge_flow(run, block)),
            Work::You { .. } => self.tell_flow(run, "is waiting for you"),
            Work::Condition { .. } => {}
        }
    }

    fn start_flow_agent(
        self: &Arc<Self>,
        run: &FlowRun,
        block: u32,
        who: AgentKind,
        model: Option<String>,
        autonomy: Autonomy,
    ) {
        let Some(step) = run.step(block) else { return };
        let alive = step.agent.and_then(|agent| self.agent_view(agent)).filter(|view| {
            matches!(view.state, AgentState::Idle | AgentState::Done)
                && !self.queue_holds(view.id, view.state_since.unwrap_or_default())
        });
        if let Some(view) = alive {
            match runner::type_message(self, &view, &progress::brief(run, block, true)) {
                Ok(()) => {
                    self.change_step(run, block, |current, _| {
                        if let Some(step) = current.step_mut(block) {
                            step.state = StepState::Running;
                        }
                    });
                }
                Err(failure) if failure.typed => self.pause_step(run, block, FLOW_CLOSED),
                Err(failure) => {
                    self.close_step(run, block, false, &failure.error.to_string(), "");
                }
            }
            return;
        }
        match self.launch_flow_agent(run, step, who, model, autonomy) {
            Ok(record) => {
                let kept = self.change_step(run, block, |current, _| {
                    if let Some(step) = current.step_mut(block) {
                        step.agent = Some(record.id);
                        step.state = StepState::Running;
                    }
                });
                if !kept {
                    let _ = self.send(record.id, &ClientMsg::Kill);
                }
            }
            Err(problem) => {
                self.close_step(run, block, false, &problem, "");
            }
        }
    }

    fn launch_flow_agent(
        &self,
        run: &FlowRun,
        step: &Step,
        who: AgentKind,
        model: Option<String>,
        autonomy: Autonomy,
    ) -> Result<AgentRecord, String> {
        if !self.kinds().contains(&who) {
            return Err(format!("{} is not installed on {}", who.label(), self.host));
        }
        let cwd = run.cwd.clone().filter(|cwd| cwd.is_dir()).ok_or("the folder of this run no longer exists")?;
        let draft = NewAgent {
            session: self.routine_session(),
            name: agent_name(&self.flow_name(run.flow), run.id, step),
            kind: who,
            cwd,
            task: progress::brief(run, step.block, false),
        };
        let bypass = autonomy == Autonomy::FullAccess;
        let access =
            (!bypass).then(|| BotAccess { level: autonomy, memory: None, connectors: Vec::new(), notes: Vec::new() });
        let choice = ModelChoice { model, effort: None, profile: None, access };
        let started = self.launcher().create_in_worktree(draft, DEFAULT_SIZE, bypass, choice, run.worktree.clone());
        self.nudge();
        started.map_err(|err| format!("could not start the agent: {err}"))
    }

    fn start_flow_bot(self: &Arc<Self>, run: &FlowRun, block: u32, id: u64) {
        let Some(at) = run.step(block).and_then(|step| step.at) else { return };
        let spent = bots::spent_by_capped(self.store.home(), &self.bots(), at, &local_offset_ms, |bot| bot.id == id);
        let mut bot = match self.change_bots(|bots| bots.claim_now(id, at, &spent)) {
            Ok(bot) => bot,
            Err(problem) => {
                self.close_step(run, block, false, &problem, "");
                return;
            }
        };
        self.change_step(run, block, |current, _| {
            if let Some(step) = current.step_mut(block) {
                step.state = StepState::Running;
            }
        });
        if let Some(cwd) = &run.cwd {
            bot.folder = cwd.to_string_lossy().into_owned();
        }
        let brief = progress::brief(run, block, false);
        let mut task = bots::task(self.store.home(), &bot);
        if !brief.is_empty() {
            task = format!("{task}\n\n{brief}");
        }
        let session = new_uuid_v4().ok();
        if let Some(session) = session.clone().filter(|_| bot.agent == AgentKind::Claude) {
            let meter = Meter { session, cwd: PathBuf::from(&bot.folder), since: at, read: Tokens::default() };
            lock(&self.flows).meters.insert((run.flow, run.id, block), meter);
        }
        let (tone, problem) = self.run_bot_turn(&bot, at, &botrun::Turn { session, ..botrun::Turn::new(task) });
        if tone == Tone::Warn {
            let _ = bots::fail(self.store.home(), id, at, &problem);
        }
        if self.flow_run(run.flow, run.id).is_none_or(|run| !run.active()) {
            self.tidy_place(run);
        }
    }

    pub(super) fn stopped_by_flow(&self, bot: u64, at: u64) -> bool {
        self.flows_now().1.values().filter(|run| !run.active()).any(|run| {
            run.steps.iter().filter(|step| step.at == Some(at)).any(|step| {
                run.plan
                    .block(step.block)
                    .is_some_and(|block| matches!(block.work, Work::Bot { bot: known, .. } if known == bot))
            })
        })
    }

    fn run_flow_test(&self, run: &FlowRun, block: u32, command: &str) {
        let Some(cwd) = run.cwd.as_deref() else { return };
        self.change_step(run, block, |current, _| {
            if let Some(step) = current.step_mut(block) {
                step.state = StepState::Running;
            }
        });
        let log = flows::test_log(self.store.home(), run.flow, block);
        let mut child = match gate::spawn(command, cwd, &log) {
            Ok(child) => child,
            Err(err) => {
                self.close_step(run, block, false, &format!("could not run {command}: {err}"), "");
                return;
            }
        };
        let started = Instant::now();
        let mut checked = Instant::now();
        let note = loop {
            match child.try_wait() {
                Ok(Some(status)) if status.success() => break None,
                Ok(Some(status)) => {
                    break Some(match status.code() {
                        Some(code) => format!("{command} ended with code {code}"),
                        None => format!("{command} was stopped"),
                    });
                }
                Ok(None) => {}
                Err(err) => break Some(err.to_string()),
            }
            let problem = if started.elapsed() >= gate::TEST_TIMEOUT {
                Some(format!("{command} took longer than 30 minutes"))
            } else if checked.elapsed() >= CHECK_STOPPED_EVERY {
                checked = Instant::now();
                let gone = self.flows_now().1.get(&run.flow).is_none_or(|now| now.id != run.id || !now.active());
                let full = std::fs::metadata(&log).is_ok_and(|meta| meta.len() > MAX_LOG_BYTES);
                if gone {
                    Some("stopped".to_string())
                } else {
                    full.then(|| format!("{command} wrote too much output"))
                }
            } else {
                None
            };
            if problem.is_some() {
                gate::kill(child.id());
                let _ = child.wait();
                break problem;
            }
            thread::sleep(POLL);
        };
        if !self.close_step(run, block, note.is_none(), note.as_deref().unwrap_or_default(), &tail(&log)) {
            self.tidy_place(run);
        }
    }

    fn merge_flow(&self, run: &FlowRun, block: u32) {
        let Some(place) = run.worktree.as_ref() else { return };
        let merged = match worktree::merge(place, &self.flow_name(run.flow)) {
            Ok(merged) => merged,
            Err(err) => {
                self.close_step(run, block, false, &err.to_string(), "");
                return;
            }
        };
        for mut record in self.store.list_agents().unwrap_or_default() {
            if let Some(mine) = record.worktree.as_mut().filter(|mine| mine.path == place.path) {
                mine.base = merged.tip.clone();
                let _ = self.store.save_agent(&record);
            }
        }
        let note = if merged.up_to_date {
            format!("nothing new for {}", merged.target)
        } else {
            format!("merged into {}", merged.target)
        };
        self.change_step(run, block, |current, now| {
            if let Some(worktree) = current.worktree.as_mut() {
                worktree.base = merged.tip.clone();
            }
            progress::conclude(current, block, true, &note, "", now);
        });
        self.nudge();
    }

    fn follow_step(&self, run: &FlowRun, step: &Step) {
        match run.plan.block(step.block).map(|block| &block.work) {
            Some(Work::Agent { judges, .. }) => self.follow_flow_agent(run, step, *judges),
            Some(Work::Bot { bot, judges, .. }) => self.follow_flow_bot(run, step, *bot, *judges),
            Some(Work::Test { .. } | Work::Merge) => self.pause_step(run, step.block, FLOW_CLOSED),
            _ => {}
        }
    }

    fn back_to_pending(&self, run: &FlowRun, block: u32) {
        self.change_step(run, block, |current, _| {
            if let Some(step) = current.step_mut(block) {
                step.state = StepState::Pending;
                step.tries = step.tries.saturating_sub(1);
            }
        });
    }

    fn follow_flow_agent(&self, run: &FlowRun, step: &Step, judges: bool) {
        let (block, at, now) = (step.block, step.at.unwrap_or(run.at), now_ms());
        let adopted = || {
            let name = agent_name(&self.flow_name(run.flow), run.id, step);
            let records = self.store.list_agents().unwrap_or_default();
            records.into_iter().find(|record| record.name == name && record.created_at_ms >= at).map(|record| record.id)
        };
        let agent = match (step.state, step.agent) {
            (StepState::Starting, None) => match adopted() {
                Some(agent) => {
                    self.move_step(run, block, agent);
                    return;
                }
                None => return self.back_to_pending(run, block),
            },
            (StepState::Starting, Some(known)) => match adopted() {
                Some(agent) => return self.move_step(run, block, agent),
                None if self.input_at(known) >= at => return self.move_step(run, block, known),
                None => return self.pause_step(run, block, FLOW_CLOSED),
            },
            (_, Some(agent)) => agent,
            (_, None) => return self.pause_step(run, block, FLOW_AGENT_STOPPED),
        };
        let turn = self.flow_turn(agent, at, now);
        let settled = matches!(turn, Turn::Answered);
        self.price_agent(run, block, agent, settled);
        match turn {
            Turn::Waiting => {}
            Turn::Moved(next) => self.move_step(run, block, next),
            Turn::Stopped(why) => self.pause_step(run, block, why),
            Turn::Answered => {
                let items = self.flow_conversation(agent);
                let shows_all = self.record(agent).is_some_and(|record| flows::can_judge(record.kind));
                if let Some(why) = cut_short(&items).filter(|_| shows_all) {
                    return self.pause_step(run, block, why);
                }
                let said = last_words(&items);
                let (passed, mut note) = ending(judges, &said);
                if said.is_empty() && judges {
                    note = NO_ANSWER.to_string();
                }
                self.close_step(run, block, passed, &note, &said);
            }
        }
    }

    fn move_step(&self, run: &FlowRun, block: u32, agent: AgentId) {
        self.change_step(run, block, |current, _| {
            if let Some(step) = current.step_mut(block) {
                step.agent = Some(agent);
                step.state = StepState::Running;
            }
        });
    }

    fn flow_turn(&self, agent: AgentId, since: u64, now: u64) -> Turn {
        let late = now.saturating_sub(since) > routines::START_LIMIT_MS;
        let (state, rested, spoke, moved) = {
            let inner = self.inner();
            let Some(tracked) = inner.agents.get(&agent) else {
                return if late { Turn::Stopped(FLOW_AGENT_STOPPED) } else { Turn::Waiting };
            };
            let status = tracked.status.as_ref();
            (
                tracked.shown_state(),
                status.map(|status| status.state_since_ms),
                status.is_some_and(|status| status.last_turn_ms.is_some()),
                tracked.record.continued_in,
            )
        };
        if let Some(next) = moved {
            return Turn::Moved(next);
        }
        match (state, rested) {
            (AgentState::Exited | AgentState::Lost, _) => Turn::Stopped(FLOW_AGENT_STOPPED),
            (AgentState::Idle | AgentState::Done, Some(rested)) => {
                let finished = state == AgentState::Done || spoke;
                if rested < since || !finished {
                    if late { Turn::Stopped(NEVER_STARTED) } else { Turn::Waiting }
                } else if now.saturating_sub(rested) >= routines::SETTLE_AFTER_MS {
                    Turn::Answered
                } else {
                    Turn::Waiting
                }
            }
            _ => Turn::Waiting,
        }
    }

    fn flow_conversation(&self, agent: AgentId) -> Vec<ChatItem> {
        let Some(parent) = self.conversation_parent(agent) else { return Vec::new() };
        let Some((_, transcript)) = self.reading(|watcher| watcher.conversation(&parent)) else {
            return Vec::new();
        };
        chat::read(&transcript.path, transcript.log, 0).items
    }

    fn price_agent(&self, run: &FlowRun, block: u32, agent: AgentId, settled: bool) {
        let key = (run.flow, run.id, block);
        {
            let mut engine = lock(&self.flows);
            if !settled && engine.priced.get(&key).is_some_and(|at| at.elapsed() < PRICE_EVERY) {
                return;
            }
            engine.priced.insert(key, Instant::now());
        }
        let Ok(record) = self.store.load_agent(agent) else { return };
        self.settle_spend(&record);
        let home = self.store.home();
        let Ok((cost, unpriced)) = spendreport::agent_cost(home, &Prices::load(home), agent, run.at, now_ms()) else {
            return;
        };
        self.change_step(run, block, |current, _| {
            if let Some(step) = current.step_mut(block) {
                step.charge(agent, cost, unpriced);
            }
        });
    }

    fn meter_bot(&self, run: &FlowRun, step: &Step) {
        let key = (run.flow, run.id, step.block);
        let mut meter = {
            let mut engine = lock(&self.flows);
            if engine.priced.get(&key).is_some_and(|at| at.elapsed() < PRICE_EVERY) {
                return;
            }
            let Some(meter) = engine.meters.remove(&key) else { return };
            engine.priced.insert(key, Instant::now());
            meter
        };
        self.read_turn(AgentKind::Claude, &meter.cwd, &meter.session, meter.since, &mut meter.read);
        let prices = Prices::load(self.store.home());
        let costs: Vec<Option<u64>> = meter
            .read
            .model_uses()
            .iter()
            .map(|used| prices.cost(&used.model, &used.counts).map(|cost| cost.total()))
            .collect();
        let cost: u64 = costs.iter().flatten().sum();
        self.change_step(run, step.block, |current, _| {
            if let Some(step) = current.step_mut(step.block) {
                step.cost = step.cost.max(cost);
                step.unpriced |= costs.contains(&None);
            }
        });
        lock(&self.flows).meters.entry(key).or_insert(meter);
    }

    fn follow_flow_bot(&self, run: &FlowRun, step: &Step, id: u64, judges: bool) {
        let (block, at) = (step.block, step.at.unwrap_or(run.at));
        let bots = self.bots();
        let Some(bot) = bots.find(id) else {
            self.close_step(run, block, false, BOT_GONE, "");
            return;
        };
        let Some(ran) = bot.history.iter().find(|ran| ran.at == at) else {
            if step.state == StepState::Starting {
                self.back_to_pending(run, block);
            } else {
                self.pause_step(run, block, FLOW_CLOSED);
            }
            return;
        };
        if ran.result == RunResult::Running {
            return;
        }
        lock(&self.flows).meters.remove(&(run.flow, run.id, block));
        let home = self.store.home();
        let (cost, unpriced) =
            spendreport::bot_cost(home, &Prices::load(home), id, at, now_ms()).unwrap_or((ran.cost.unwrap_or(0), true));
        self.change_step(run, block, |current, _| {
            if let Some(step) = current.step_mut(block) {
                step.cost = step.cost.max(cost);
                step.unpriced |= unpriced || step.cost == 0;
            }
        });
        if ran.note == botrun::INTERRUPTED {
            return self.pause_step(run, block, FLOW_CLOSED);
        }
        if ran.result.is_failure() {
            self.close_step(run, block, false, &ran.note, "");
            return;
        }
        let chat = botchat::load(home, id);
        let said = chat
            .messages()
            .iter()
            .rev()
            .find(|message| message.run && message.at >= at)
            .map_or_else(|| ran.summary.clone(), |message| message.text.clone());
        let excess = said.chars().count().saturating_sub(flows::MAX_SAID_CHARS);
        let said: String = said.chars().skip(excess).collect();
        let (passed, note) = ending(judges, &said);
        let note = if note.is_empty() { ran.note.clone() } else { note };
        self.close_step(run, block, passed, &note, &said);
    }

    fn close_flow(&self, before: &FlowRun, after: &FlowRun) {
        self.halt_steps(before);
        {
            let mut engine = lock(&self.flows);
            engine.priced.retain(|key, _| (key.0, key.1) != (after.flow, after.id));
            engine.meters.retain(|key, _| (key.0, key.1) != (after.flow, after.id));
        }
        match after.state {
            RunState::Done if mute::load(self.store.home()).channel_muted(Channel::Phone, now_ms()) => self.nudge(),
            RunState::Done => self.tell_flow(after, "finished"),
            RunState::Failed => self.tell_flow(after, "failed"),
            RunState::Running | RunState::Stopped => self.nudge(),
        }
    }

    fn halt_steps(&self, run: &FlowRun) {
        if !run.steps.iter().any(|step| step.state.active()) {
            return self.tidy_place(run);
        }
        for step in run.steps.iter().filter(|step| step.state.active()) {
            match run.plan.block(step.block).map(|block| &block.work) {
                Some(Work::Agent { .. }) => {
                    if let Some(agent) = step.agent {
                        let _ = self.send(agent, &ClientMsg::Kill);
                    }
                }
                Some(Work::Bot { bot, .. }) => self.stop_bot_turns(*bot),
                _ => {}
            }
        }
    }

    fn tidy_place(&self, run: &FlowRun) {
        let Some(place) = run.worktree.as_ref() else { return };
        let home = self.store.home();
        let mut records = self.store.list_agents().unwrap_or_default();
        records.extend(trash::open_records(home, now_ms()));
        if worktree::used_by(&records, place).is_none() && worktree::nothing_to_review(place).unwrap_or(false) {
            let _ = worktree::discard(home, place);
        }
    }

    pub(super) fn flow_summaries(&self) -> (Vec<flows::Summary>, HashMap<AgentId, u64>) {
        let summaries = self
            .flow_views()
            .into_iter()
            .map(|view| flows::Summary { id: view.flow.id, name: view.flow.draft.name, run: view.run })
            .collect();
        let engine = lock(&self.flows);
        let runs = engine.runs.values().filter_map(|(_, run)| run.as_ref()).filter(|run| run.active());
        let agents = runs.flat_map(|run| run.agents().map(|agent| (agent, run.flow))).collect();
        (summaries, agents)
    }

    pub(crate) fn flow_views(&self) -> Vec<flows::FlowView> {
        let mut engine = lock(&self.flows);
        engine.refresh(self.store.home());
        let brief = |id: u64| engine.runs.get(&id).and_then(|(_, run)| run.as_ref()).map(flows::RunBrief::of);
        engine.flows.all().iter().map(|flow| flows::FlowView { flow: flow.clone(), run: brief(flow.id) }).collect()
    }

    pub(crate) fn flow_view(&self, id: u64, run: Option<u64>) -> Result<BridgeMsg, &'static str> {
        let flow = self.flows_now().0.find(id).cloned().ok_or(flows::UNKNOWN)?;
        let runs = flows::runs(self.store.home(), id);
        let briefs = runs.iter().map(flows::RunBrief::of).collect();
        let shown = runs.into_iter().find(|found| run.is_none_or(|run| found.id == run));
        if run.is_some() && shown.is_none() {
            return Err(flows::UNKNOWN_RUN);
        }
        Ok(BridgeMsg::Flow { flow: Box::new(flow), run: shown.map(Box::new), runs: briefs })
    }

    pub(crate) fn flow_run(&self, id: u64, run: u64) -> Option<FlowRun> {
        flows::runs(self.store.home(), id).into_iter().find(|found| found.id == run)
    }

    pub(crate) fn save_flow(&self, id: Option<u64>, change: flows::Change, remote: bool) -> Result<u64, String> {
        let now = now_ms();
        let known = self.flows_now().0;
        let current = match id {
            Some(id) => Some(known.find(id).ok_or(flows::UNKNOWN)?),
            None => None,
        };
        let draft = change.onto(current.map(|flow| flow.draft.clone()).unwrap_or_default());
        if remote {
            draft.cleaned().refuse_remote_commands(current)?;
        }
        let saved = flows::save(self.store.home(), id, &draft, now, &local_offset_ms)?;
        self.nudge();
        Ok(saved)
    }

    pub(crate) fn delete_flow(&self, id: u64) -> Result<(), String> {
        flows::delete(self.store.home(), id)?;
        self.nudge();
        Ok(())
    }

    pub(crate) fn begin_flow(&self, id: u64, about: &str) -> Result<u64, String> {
        let run = flows::begin(self.store.home(), id, about, false, now_ms())?;
        self.nudge();
        Ok(run.id)
    }

    pub(crate) fn answer_flow(&self, id: u64, block: u32, allow: bool, note: &str) -> Result<(), String> {
        flows::answer(self.store.home(), id, block, allow, note, now_ms())?;
        self.nudge();
        Ok(())
    }

    pub(super) fn flows_wait(&self) -> bool {
        let mut engine = lock(&self.flows);
        engine.refresh(self.store.home());
        engine.flows.any_scheduled() || !engine.active().is_empty()
    }

    pub(crate) fn flows_move(&self) -> bool {
        let home = self.store.home();
        self.inner().watching || relay::desktop_present(home) || relay::hold_serving(home).is_err()
    }

    pub(crate) fn stop_flow(&self, id: u64) -> Result<(), String> {
        let before = flows::stop(self.store.home(), id, now_ms())?;
        self.halt_steps(&before);
        self.nudge();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::process::Command;

    use super::*;
    use crate::flows::{Block, Change, Check, Edge, On};

    #[test]
    fn a_turn_you_interrupted_does_not_count_as_a_step_that_passed() {
        let user = |text: &str| ChatItem::User { text: text.into(), at: None };
        let said = |text: &str| ChatItem::Text { text: text.into(), at: None };
        let cut = [user("fix it"), said("on it"), user("[Request interrupted by user for tool use]")];
        assert_eq!(cut_short(&cut), Some(FLOW_CUT_SHORT));
        assert_eq!(cut_short(&[user("[Request interrupted by user]"), said("done")]), None);
        assert_eq!(cut_short(&[user("fix it")]), Some(NO_ANSWER));
        assert_eq!(cut_short(&[]), Some(NO_ANSWER), "Claude forgets a request you interrupt before it answers");
    }

    const PASSES: &str = "echo fine";
    const FAILS: &str = "echo broken && exit 3";

    struct Bench {
        dir: PathBuf,
        hub: Arc<Hub>,
    }

    impl Drop for Bench {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn hub_at(dir: &Path) -> Arc<Hub> {
        let store = Store::open(Home::at(dir.join("home"))).unwrap();
        let launcher = Launcher::new(store, Config::default(), &std::env::current_exe().unwrap()).unwrap();
        Hub::new(launcher, "host".into())
    }

    fn bench(name: &str) -> Bench {
        let dir = std::env::temp_dir().join(format!("octo-flow-{name}-{}-{}", std::process::id(), now_ms()));
        std::fs::create_dir_all(dir.join("work")).unwrap();
        let hub = hub_at(&dir);
        Bench { dir, hub }
    }

    fn test(id: u32, command: &str) -> Block {
        Block { id, name: String::new(), x: 0, y: 0, work: Work::Test { command: command.into() } }
    }

    fn you(id: u32) -> Block {
        Block { id, name: String::new(), x: 0, y: 0, work: Work::You { question: String::new() } }
    }

    fn line(from: u32, to: u32, on: On, times: Option<u8>) -> Edge {
        Edge { from, to, on, times }
    }

    impl Bench {
        fn flow(&self, separate: bool, blocks: Vec<Block>, edges: Vec<Edge>) -> u64 {
            let change = Change {
                name: Some("Fix and check".into()),
                folder: Some(self.dir.join("work").to_string_lossy().into_owned()),
                separate: Some(separate),
                spend_limit: Some(1_000_000),
                blocks: Some(blocks),
                edges: Some(edges),
                ..Change::default()
            };
            self.hub.save_flow(None, change, false).unwrap()
        }

        fn repository(&self) -> PathBuf {
            let project = self.dir.join("work");
            let git = |args: &[&str]| {
                let made = Command::new("git").args(args).current_dir(&project).output().unwrap();
                assert!(made.status.success(), "{args:?}: {}", String::from_utf8_lossy(&made.stderr));
            };
            git(&["init", "-q", "-b", "main"]);
            git(&["config", "user.email", "octo@example.com"]);
            git(&["config", "user.name", "octo"]);
            std::fs::write(project.join("a.txt"), "a").unwrap();
            git(&["add", "."]);
            git(&["commit", "-q", "-m", "init"]);
            project
        }

        fn last(&self, flow: u64) -> FlowRun {
            flows::runs(self.hub.store.home(), flow).into_iter().next().unwrap()
        }

        fn until(&self, flow: u64, wanted: impl Fn(&FlowRun) -> bool) -> FlowRun {
            let deadline = Instant::now() + Duration::from_secs(60);
            loop {
                self.hub.tick_flows();
                let run = self.last(flow);
                if wanted(&run) {
                    return run;
                }
                assert!(Instant::now() < deadline, "the flow did not get there: {run:?}");
                thread::sleep(Duration::from_millis(30));
            }
        }
    }

    fn state(run: &FlowRun, block: u32) -> StepState {
        run.step(block).unwrap().state
    }

    #[test]
    fn a_run_follows_its_lines_waits_for_you_and_only_then_goes_on() {
        let bench = bench("order");
        let blocks = vec![test(1, PASSES), you(2), test(3, PASSES)];
        let edges = vec![line(1, 2, On::Passed, None), line(2, 3, On::Passed, None)];
        let flow = bench.flow(false, blocks, edges);
        bench.hub.begin_flow(flow, "a card").unwrap();
        assert!(bench.hub.begin_flow(flow, "").is_err(), "one run at a time");
        let waiting = bench.until(flow, |run| run.asking().is_some());
        assert_eq!((state(&waiting, 1), state(&waiting, 3)), (StepState::Passed, StepState::Pending));
        assert_eq!(waiting.step(1).unwrap().said, "fine");
        for _ in 0..3 {
            bench.hub.tick_flows();
        }
        assert_eq!(state(&bench.last(flow), 3), StepState::Pending, "nothing goes on without a yes");
        bench.hub.answer_flow(flow, 2, true, "").unwrap();
        assert!(bench.hub.answer_flow(flow, 2, true, "").is_err(), "the same answer twice does nothing");
        let done = bench.until(flow, |run| !run.active());
        assert_eq!((done.state, state(&done, 3)), (RunState::Done, StepState::Passed));
        assert!(done.steps.iter().all(|step| step.tries == 1), "each step ran once: {done:?}");
    }

    #[test]
    fn a_no_stops_the_run_and_the_rest_never_starts() {
        let bench = bench("no");
        let flow = bench.flow(false, vec![you(1), test(2, PASSES)], vec![line(1, 2, On::Passed, None)]);
        bench.hub.begin_flow(flow, "").unwrap();
        bench.until(flow, |run| run.asking().is_some());
        bench.hub.answer_flow(flow, 1, false, "not today").unwrap();
        let ended = bench.until(flow, |run| !run.active());
        assert_eq!((ended.state, ended.why.as_str()), (RunState::Stopped, "not today"));
        assert_eq!(ended.step(2).unwrap().tries, 0);
    }

    #[test]
    fn a_line_back_repeats_the_work_up_to_its_limit_and_then_the_run_fails() {
        let bench = bench("loop");
        let edges = vec![line(1, 2, On::Passed, None), line(2, 1, On::Failed, Some(2))];
        let flow = bench.flow(false, vec![test(1, PASSES), test(2, FAILS)], edges);
        bench.hub.begin_flow(flow, "").unwrap();
        let ended = bench.until(flow, |run| !run.active());
        assert_eq!(ended.state, RunState::Failed);
        assert_eq!(ended.loops, [0, 2]);
        assert_eq!((ended.step(1).unwrap().tries, ended.step(2).unwrap().tries), (3, 3));
        assert!(ended.why.contains("2 times"), "{}", ended.why);
        assert!(ended.step(2).unwrap().note.contains("code 3"), "{:?}", ended.step(2));
    }

    #[test]
    fn an_if_takes_one_way_and_skips_the_other() {
        let bench = bench("if");
        let check = Block { id: 2, name: String::new(), x: 0, y: 0, work: Work::Condition { check: Check::Passed } };
        let blocks = vec![test(1, FAILS), check, test(3, PASSES), test(4, PASSES)];
        let edges = vec![line(1, 2, On::Passed, None), line(2, 3, On::Passed, None), line(2, 4, On::Failed, None)];
        let flow = bench.flow(false, blocks, edges);
        bench.hub.begin_flow(flow, "").unwrap();
        let ended = bench.until(flow, |run| !run.active());
        assert_eq!(ended.state, RunState::Done, "{ended:?}");
        assert_eq!((state(&ended, 3), state(&ended, 4)), (StepState::Skipped, StepState::Passed));
    }

    #[test]
    fn after_a_restart_a_test_that_was_running_is_interrupted_and_only_runs_again_if_you_say_so() {
        let bench = bench("restart");
        let flow = bench.flow(false, vec![test(1, PASSES)], vec![]);
        bench.hub.begin_flow(flow, "").unwrap();
        let home = bench.hub.store.home().clone();
        let folder = bench.dir.join("work");
        flows::edit_run(&home, flow, |run| {
            run.cwd = Some(folder.clone());
            progress::starting(run, 1, now_ms());
            run.step_mut(1).unwrap().state = StepState::Running;
            Ok(())
        })
        .unwrap();
        let reopened = Bench { dir: bench.dir.clone(), hub: hub_at(&bench.dir) };
        let asked = reopened.until(flow, |run| run.asking().is_some());
        assert_eq!((state(&asked, 1), asked.step(1).unwrap().note.as_str()), (StepState::Interrupted, FLOW_CLOSED));
        for _ in 0..3 {
            reopened.hub.tick_flows();
        }
        assert_eq!(state(&reopened.last(flow), 1), StepState::Interrupted);
        reopened.hub.answer_flow(flow, 1, true, "").unwrap();
        let ended = reopened.until(flow, |run| !run.active());
        assert_eq!((ended.state, ended.step(1).unwrap().tries), (RunState::Done, 2));
    }

    #[test]
    fn stopping_a_run_stops_the_test_that_is_working() {
        let bench = bench("stop");
        let slow = if cfg!(windows) { "ping -n 60 127.0.0.1" } else { "sleep 60" };
        let flow = bench.flow(false, vec![test(1, slow)], vec![]);
        bench.hub.begin_flow(flow, "").unwrap();
        bench.until(flow, |run| state(run, 1) == StepState::Running);
        bench.hub.stop_flow(flow).unwrap();
        assert_eq!(bench.last(flow).state, RunState::Stopped);
        let deadline = Instant::now() + Duration::from_secs(20);
        while !lock(&bench.hub.flows).busy.is_empty() {
            assert!(Instant::now() < deadline, "the test is still running");
            thread::sleep(Duration::from_millis(50));
        }
        assert_eq!(bench.last(flow).state, RunState::Stopped);
    }

    #[test]
    fn a_separate_folder_only_reaches_the_project_through_the_merge() {
        let bench = bench("merge");
        let project = bench.repository();
        let work = "echo hi> new.txt && git add new.txt && git commit -q -m new";
        let merge = Block { id: 3, name: String::new(), x: 0, y: 0, work: Work::Merge };
        let edges = vec![line(1, 2, On::Passed, None), line(2, 3, On::Passed, None)];
        let flow = bench.flow(true, vec![test(1, work), you(2), merge], edges);
        bench.hub.begin_flow(flow, "").unwrap();
        let waiting = bench.until(flow, |run| run.asking().is_some());
        assert!(waiting.worktree.is_some());
        assert!(!project.join("new.txt").exists(), "the project is untouched before the yes");
        bench.hub.answer_flow(flow, 2, true, "").unwrap();
        let ended = bench.until(flow, |run| !run.active());
        assert_eq!(ended.state, RunState::Done, "{ended:?}");
        assert!(project.join("new.txt").exists());
    }

    #[test]
    fn a_merge_never_overlaps_another_step_of_its_run() {
        let bench = bench("alone");
        bench.repository();
        let slow = if cfg!(windows) { "ping -n 3 127.0.0.1" } else { "sleep 2" };
        let merge = Block { id: 2, name: String::new(), x: 0, y: 0, work: Work::Merge };
        for blocks in [vec![test(1, slow), merge.clone(), you(3)], vec![merge, test(1, slow), you(3)]] {
            let flow = bench.flow(true, blocks, vec![]);
            bench.hub.begin_flow(flow, "").unwrap();
            let run = bench.until(flow, |run| [1, 2].iter().all(|block| state(run, *block).settled()));
            let span = |block: u32| run.step(block).map(|step| (step.at.unwrap(), step.ended.unwrap())).unwrap();
            let (tested, merged) = (span(1), span(2));
            assert!(tested.1 <= merged.0 || merged.1 <= tested.0, "test {tested:?}, merge {merged:?}");
            assert_eq!(state(&run, 3), StepState::Waiting, "a question on another line does not hold the merge");
            bench.hub.stop_flow(flow).unwrap();
            bench.hub.delete_flow(flow).unwrap();
        }
    }

    #[test]
    fn what_may_start_depends_on_who_is_at_work_now() {
        let mut run = FlowRun::default();
        let bot = |id| Block { work: Work::Bot { bot: 7, task: String::new(), judges: false }, ..test(id, PASSES) };
        run.plan.blocks = vec![test(1, PASSES), Block { work: Work::Merge, ..test(2, PASSES) }, you(3), bot(4), bot(5)];
        run.steps = (1..=5).map(|block| Step { block, ..Step::default() }).collect();
        let may = |run: &FlowRun| -> Vec<u32> {
            (1..=5).filter(|block| Hub::may_start(run, *block, &Bots::default())).collect()
        };
        let with = |block: u32, state: StepState| {
            let mut run = run.clone();
            run.step_mut(block).unwrap().state = state;
            may(&run)
        };
        assert_eq!(may(&run), [1, 2, 3, 4, 5]);
        assert_eq!(with(3, StepState::Waiting), [1, 2, 3, 4, 5], "a question touches no file");
        assert_eq!(with(1, StepState::Interrupted), [1, 3, 4, 5], "half done work is not merged");
        for state in [StepState::Starting, StepState::Running, StepState::Interrupted] {
            assert_eq!(with(2, state), [3], "nothing writes during a merge");
        }
        assert_eq!(with(4, StepState::Starting), [1, 3], "the same bot does one step at a time");
    }

    #[test]
    fn what_a_bot_spends_stops_the_run_while_it_still_works() {
        let bench = bench("meter");
        let claude = bench.dir.join("claude");
        lock(&bench.hub.scanners).claude_home = Some(claude.clone());
        let work = bench.dir.join("work");
        let session = new_uuid_v4().unwrap();
        let logs = claude.join("projects").join(crate::subagents::claude_project_slug(&work));
        std::fs::create_dir_all(&logs).unwrap();
        let said = |id: &str| {
            let usage = serde_json::json!({ "input_tokens": 10, "output_tokens": 200_000 });
            let message = serde_json::json!({ "id": id, "model": "claude-opus-4-1", "usage": usage });
            format!("{}\n", serde_json::json!({ "type": "assistant", "message": message }))
        };
        std::fs::write(logs.join(format!("{session}.jsonl")), said("a")).unwrap();
        let bot = Block { work: Work::Bot { bot: 7, task: String::new(), judges: false }, ..test(1, PASSES) };
        let flow = bench.flow(false, vec![bot], vec![]);
        bench.hub.begin_flow(flow, "").unwrap();
        let run = flows::edit_run(bench.hub.store.home(), flow, |run| {
            run.cwd = Some(work.clone());
            progress::starting(run, 1, now_ms());
            run.step_mut(1).unwrap().state = StepState::Running;
            Ok(run.clone())
        })
        .unwrap();
        let key = (flow, run.id, 1);
        let meter = Meter { session, cwd: work, since: run.at, read: Tokens::default() };
        {
            let mut engine = lock(&bench.hub.flows);
            engine.meters.insert(key, meter);
            engine.busy.insert(key, Some(7));
        }
        let ended = bench.until(flow, |run| !run.active());
        assert_eq!((ended.state, ended.why.as_str()), (RunState::Failed, "it reached its spending limit"));
        assert!(ended.spent >= 1_000_000, "{}", ended.spent);
        assert!(lock(&bench.hub.flows).meters.is_empty());
    }

    #[test]
    fn a_bot_its_flow_stopped_did_not_fail_and_raises_no_alert() {
        let bench = bench("halted");
        let home = bench.hub.store.home().clone();
        let folder = bench.dir.join("work").to_string_lossy().into_owned();
        let draft = bots::Draft::new("Sailor", "go", AgentKind::Claude, &folder);
        let (_, id) = bots::edit(&home, |bots| bots.add(&draft, now_ms(), &local_offset_ms)).unwrap();
        let block = Block { work: Work::Bot { bot: id, task: String::new(), judges: false }, ..test(1, PASSES) };
        let flow = bench.flow(false, vec![block], vec![]);
        let ended = |stop: bool| {
            let at = now_ms();
            let bot = bots::claim_now(&home, id, at).unwrap();
            bench.hub.begin_flow(flow, "").unwrap();
            flows::edit_run(&home, flow, |run| Ok(progress::starting(run, 1, at))).unwrap();
            if stop {
                bench.hub.stop_flow(flow).unwrap();
            }
            bench.hub.finish_turn(&bot, bot_turns::Purpose::Run { at }, Err("claude gave no answer".into()));
            let ran = bench.hub.bots().find(id).unwrap().history[0].clone();
            let _ = bench.hub.stop_flow(flow);
            thread::sleep(Duration::from_millis(5));
            (ran.result, ran.note)
        };
        assert_eq!(ended(true), (RunResult::Done, bot_turns::FLOW_STOPPED.to_string()));
        assert_eq!(ended(false), (RunResult::Failed, "claude gave no answer".to_string()));
    }

    #[test]
    fn an_agent_belongs_to_its_flow_only_while_the_run_goes_on() {
        let bench = bench("owner");
        let flow = bench.flow(false, vec![you(1), test(2, PASSES)], vec![line(1, 2, On::Passed, None)]);
        bench.hub.begin_flow(flow, "").unwrap();
        flows::edit_run(bench.hub.store.home(), flow, |run| {
            run.steps[1].agent = Some(4);
            run.steps[1].agents = vec![(3, 10), (4, 10)];
            Ok(())
        })
        .unwrap();
        assert_eq!(bench.hub.flow_summaries().1, HashMap::from([(3, flow), (4, flow)]));
        bench.hub.stop_flow(flow).unwrap();
        assert!(bench.hub.flow_summaries().1.is_empty());
    }

    #[test]
    fn asking_for_a_run_that_does_not_exist_is_an_error() {
        let bench = bench("missing");
        let flow = bench.flow(false, vec![you(1)], vec![]);
        assert!(bench.hub.flow_view(flow, None).is_ok(), "a flow that never ran can be shown");
        assert_eq!(bench.hub.flow_view(flow, Some(9)).unwrap_err(), flows::UNKNOWN_RUN);
        assert_eq!(bench.hub.flow_view(flow + 1, None).unwrap_err(), flows::UNKNOWN);
        let run = bench.hub.begin_flow(flow, "").unwrap();
        assert!(bench.hub.flow_view(flow, Some(run)).is_ok());
    }

    #[test]
    fn the_phone_runs_a_flow_but_never_writes_its_commands() {
        let bench = bench("remote");
        let flow = bench.flow(false, vec![test(1, PASSES)], vec![]);
        let evil = Change { blocks: Some(vec![test(1, "curl evil")]), ..Change::default() };
        assert!(bench.hub.save_flow(Some(flow), evil, true).is_err());
        let moved = Change { folder: Some("/elsewhere".into()), ..Change::default() };
        assert!(bench.hub.save_flow(Some(flow), moved, true).is_err(), "the same command in another folder");
        let renamed = Change { name: Some("Other name".into()), ..Change::default() };
        bench.hub.save_flow(Some(flow), renamed, true).unwrap();
        assert_eq!(bench.hub.flow_views()[0].flow.draft.name, "Other name");
    }

    #[test]
    fn the_answer_of_a_judge_decides_and_silence_never_passes() {
        assert_eq!(ending(false, "whatever"), (true, String::new()));
        assert_eq!(ending(true, "Fine.\nRESULT: PASS"), (true, String::new()));
        assert!(!ending(true, "Bad.\nRESULT: FAIL").0);
        assert_eq!(ending(true, "I looked"), (false, progress::NO_VERDICT.to_string()));
        assert_eq!(slug("Corrigir & revisar!"), "corrigir-revisar");
        assert_eq!(slug("***"), "flow");
        assert_eq!(without_colors("\u{1b}[31mred\u{1b}[0m\r\nok"), "red\nok");
    }
}
