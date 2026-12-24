use std::collections::{HashMap, HashSet};
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::bots::Autonomy;
use crate::fsutil;
use crate::model::{AgentId, AgentKind, Worktree};
use crate::models;
use crate::orchestrator::relay::{self, Presence};
use crate::paths::{Home, create_private_dir};
use crate::routines::{ON_TIME_MS, Offset, Schedule, Stamp};
use crate::tokens;

pub mod progress;
pub mod ready;

const DIR: &str = "flows";
const FILE: &str = "flows.json";
const LOCK_FILE: &str = "flows.lock";
const ENGINE_FILE: &str = "engine.lock";
const LOCK_WAIT: Duration = Duration::from_secs(2);

pub const MAX_FLOWS: usize = 50;
pub const MAX_BLOCKS: usize = 40;
pub const MAX_EDGES: usize = 80;
pub const MAX_NAME_CHARS: usize = 60;
pub const MAX_FOLDER_CHARS: usize = 1_024;
pub const MAX_TASK_BYTES: usize = 32 * 1_024;
pub const MAX_COMMAND_CHARS: usize = 1_000;
pub const MAX_INPUT_CHARS: usize = 4_000;
pub const MAX_TIMES: u8 = 20;
pub const MAX_SCHEDULES: usize = 8;
pub const MAX_SAID_CHARS: usize = 4_000;
pub const MAX_NOTE_CHARS: usize = 300;
pub const MAX_LOG: usize = 200;
pub const MAX_RUNS: usize = 10;
const MAX_POSITION: i32 = 20_000;

const EMPTY_NAME: &str = "give the flow a name";
const NAME_TOO_LONG: &str = "a flow name can have up to 60 characters";
const TAKEN: &str = "there is already a flow with that name";
const NO_FOLDER: &str = "choose the folder of the flow";
const FOLDER_TOO_LONG: &str = "that folder path is too long";
const NO_LIMIT: &str = "a flow needs a spending limit above zero";
const TOO_MANY: &str = "too many flows; delete some first";
const NO_BLOCKS: &str = "add at least one block to the flow";
const TOO_MANY_BLOCKS: &str = "a flow can have up to 40 blocks";
const TOO_MANY_EDGES: &str = "a flow can have up to 80 connections";
const TOO_MANY_SCHEDULES: &str = "a flow can have up to 8 schedules";
const REPEATED_BLOCK: &str = "two blocks have the same number";
const LOOSE_EDGE: &str = "a connection points to a block that is not in the flow";
const REPEATED_EDGE: &str = "two blocks are connected twice in the same way";
const NO_TASK: &str = "write what each agent should do";
const TASK_TOO_LONG: &str = "what an agent should do can have up to 32768 bytes";
const CANNOT_JUDGE: &str = "cannot say if its own work passed; only Claude and Codex can";
const NOT_AI: &str = "a block needs an AI agent, not a terminal";
const BAD_MODEL: &str = "that model name is not valid";
const UNMETERED: &str = "does not report what it spends, so a flow with a spending limit cannot use it";
const NO_COMMAND: &str = "write the command each test runs";
const COMMAND_TOO_LONG: &str = "a test command can have up to 1000 characters";
const NO_BOT: &str = "choose the bot of each bot block";
const FREE_LOOP: &str = "a connection that goes back needs a limit of times, from 1 to 20";
const NOT_BACK: &str = "a limit of times only fits a connection that goes back to an earlier block";
const NO_START: &str = "a flow needs a block to start from";
const MERGE_IN_PLACE: &str = "a merge needs the flow to work in a separate folder";
const REMOTE_COMMAND: &str = "test commands can only be written on the computer that runs them";
pub const UNKNOWN: &str = "that flow no longer exists";
const RUNNING: &str = "stop the flow before changing or deleting it";
const ALREADY: &str = "that flow is already running";
const INPUT_TOO_LONG: &str = "what this run is about can have up to 4000 characters";
pub const NO_RUN: &str = "that flow is not running";
pub const UNKNOWN_RUN: &str = "that flow has no such run";
const NOT_ASKING: &str = "that step is not waiting for you";

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum On {
    Passed,
    Failed,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(tag = "when", rename_all = "camelCase")]
pub enum Check {
    Passed,
    Failed,
    Spent { over: u64 },
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Work {
    Agent {
        #[serde(rename = "agent")]
        who: AgentKind,
        #[serde(default)]
        model: Option<String>,
        #[serde(default)]
        autonomy: Autonomy,
        #[serde(default)]
        task: String,
        #[serde(default)]
        judges: bool,
    },
    Bot {
        bot: u64,
        #[serde(default)]
        task: String,
        #[serde(default)]
        judges: bool,
    },
    Test {
        #[serde(default)]
        command: String,
    },
    Condition {
        check: Check,
    },
    You {
        #[serde(default)]
        question: String,
    },
    Merge,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Block {
    pub id: u32,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub x: i32,
    #[serde(default)]
    pub y: i32,
    #[serde(flatten)]
    pub work: Work,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Edge {
    pub from: u32,
    pub to: u32,
    #[serde(default = "passed")]
    pub on: On,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub times: Option<u8>,
}

fn passed() -> On {
    On::Passed
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Plan {
    pub folder: String,
    pub separate: bool,
    pub spend_limit: u64,
    pub blocks: Vec<Block>,
    pub edges: Vec<Edge>,
}

impl Plan {
    pub fn block(&self, id: u32) -> Option<&Block> {
        self.blocks.iter().find(|block| block.id == id)
    }

    pub fn forward(&self) -> impl Iterator<Item = &Edge> {
        self.edges.iter().filter(|edge| edge.times.is_none())
    }

    pub fn reach(&self, from: u32) -> HashSet<u32> {
        let mut seen = HashSet::from([from]);
        let mut open = vec![from];
        while let Some(at) = open.pop() {
            for edge in self.forward().filter(|edge| edge.from == at) {
                if seen.insert(edge.to) {
                    open.push(edge.to);
                }
            }
        }
        seen
    }

    fn check(&self) -> Result<(), String> {
        let refuse = |text: &str| Err(text.to_string());
        if self.folder.trim().is_empty() {
            return refuse(NO_FOLDER);
        }
        if self.folder.chars().count() > MAX_FOLDER_CHARS {
            return refuse(FOLDER_TOO_LONG);
        }
        if self.spend_limit == 0 {
            return refuse(NO_LIMIT);
        }
        if self.blocks.is_empty() {
            return refuse(NO_BLOCKS);
        }
        if self.blocks.len() > MAX_BLOCKS {
            return refuse(TOO_MANY_BLOCKS);
        }
        if self.edges.len() > MAX_EDGES {
            return refuse(TOO_MANY_EDGES);
        }
        let ids: HashSet<u32> = self.blocks.iter().map(|block| block.id).collect();
        if ids.len() != self.blocks.len() {
            return refuse(REPEATED_BLOCK);
        }
        if self.edges.iter().any(|edge| !ids.contains(&edge.from) || !ids.contains(&edge.to)) {
            return refuse(LOOSE_EDGE);
        }
        let pairs: HashSet<(u32, u32, On)> = self.edges.iter().map(|edge| (edge.from, edge.to, edge.on)).collect();
        if pairs.len() != self.edges.len() {
            return refuse(REPEATED_EDGE);
        }
        for block in &self.blocks {
            check_block(block)?;
        }
        self.check_path()
    }

    fn check_path(&self) -> Result<(), String> {
        let mut waiting: HashMap<u32, usize> = self.blocks.iter().map(|block| (block.id, 0)).collect();
        for edge in self.forward() {
            *waiting.entry(edge.to).or_default() += 1;
        }
        let mut ready: Vec<u32> = waiting.iter().filter(|(_, count)| **count == 0).map(|(id, _)| *id).collect();
        if ready.is_empty() {
            return Err(if self.edges.is_empty() { NO_START } else { FREE_LOOP }.to_string());
        }
        let mut sorted = 0;
        while let Some(id) = ready.pop() {
            sorted += 1;
            for edge in self.forward().filter(|edge| edge.from == id) {
                let left = waiting.entry(edge.to).or_default();
                *left -= 1;
                if *left == 0 {
                    ready.push(edge.to);
                }
            }
        }
        if sorted < self.blocks.len() {
            return Err(FREE_LOOP.to_string());
        }
        for edge in &self.edges {
            let Some(times) = edge.times else { continue };
            if times == 0 || times > MAX_TIMES {
                return Err(FREE_LOOP.to_string());
            }
            if !self.reach(edge.to).contains(&edge.from) {
                return Err(NOT_BACK.to_string());
            }
        }
        let merges = self.blocks.iter().filter(|block| block.work == Work::Merge);
        if !self.separate && merges.count() > 0 {
            return Err(MERGE_IN_PLACE.to_string());
        }
        Ok(())
    }

    fn commands(&self) -> HashSet<&str> {
        self.blocks
            .iter()
            .filter_map(|block| match &block.work {
                Work::Test { command } => Some(command.trim()),
                _ => None,
            })
            .collect()
    }
}

fn check_block(block: &Block) -> Result<(), String> {
    let refuse = |text: &str| Err(text.to_string());
    if block.name.chars().count() > MAX_NAME_CHARS {
        return refuse(NAME_TOO_LONG);
    }
    match &block.work {
        Work::Agent { who, model, task, judges, .. } => {
            if !who.is_ai() {
                return refuse(NOT_AI);
            }
            if !tokens::supports(*who) {
                return Err(format!("{} {UNMETERED}", who.label()));
            }
            if *judges && !can_judge(*who) {
                return Err(format!("{} {CANNOT_JUDGE}", who.label()));
            }
            if model.as_deref().is_some_and(|model| !models::is_valid_id(model)) {
                return refuse(BAD_MODEL);
            }
            if task.trim().is_empty() {
                return refuse(NO_TASK);
            }
            if task.len() > MAX_TASK_BYTES {
                return refuse(TASK_TOO_LONG);
            }
        }
        Work::Bot { bot, task, .. } => {
            if *bot == 0 {
                return refuse(NO_BOT);
            }
            if task.len() > MAX_TASK_BYTES {
                return refuse(TASK_TOO_LONG);
            }
        }
        Work::Test { command } => {
            if command.trim().is_empty() {
                return refuse(NO_COMMAND);
            }
            if command.chars().count() > MAX_COMMAND_CHARS || command.contains(['\n', '\r', '\0']) {
                return refuse(COMMAND_TOO_LONG);
            }
        }
        Work::You { question } => {
            if question.len() > MAX_TASK_BYTES {
                return refuse(TASK_TOO_LONG);
            }
        }
        Work::Condition { .. } | Work::Merge => {}
    }
    Ok(())
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Draft {
    pub name: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub schedules: Vec<Schedule>,
    pub paused: bool,
    #[serde(flatten)]
    pub plan: Plan,
}

impl Draft {
    pub fn cleaned(&self) -> Self {
        let mut draft = self.clone();
        draft.name = draft.name.trim().to_string();
        draft.plan.folder = draft.plan.folder.trim().to_string();
        for block in &mut draft.plan.blocks {
            block.name = block.name.trim().to_string();
            block.x = block.x.clamp(-MAX_POSITION, MAX_POSITION);
            block.y = block.y.clamp(-MAX_POSITION, MAX_POSITION);
            if let Work::Agent { model, .. } = &mut block.work {
                *model = model.take().map(|model| model.trim().to_string()).filter(|model| !model.is_empty());
            }
        }
        draft
    }

    pub fn check(&self) -> Result<(), String> {
        if self.name.is_empty() {
            return Err(EMPTY_NAME.to_string());
        }
        if self.name.chars().count() > MAX_NAME_CHARS {
            return Err(NAME_TOO_LONG.to_string());
        }
        if self.schedules.len() > MAX_SCHEDULES {
            return Err(TOO_MANY_SCHEDULES.to_string());
        }
        for schedule in &self.schedules {
            schedule.validate()?;
        }
        self.plan.check()
    }

    pub fn refuse_remote_commands(&self, current: Option<&Flow>) -> Result<(), String> {
        let known = current.map(|flow| flow.draft.plan.commands()).unwrap_or_default();
        let moved = current.is_some_and(|flow| flow.draft.plan.folder != self.plan.folder);
        let asked = self.plan.commands();
        if asked.is_subset(&known) && (asked.is_empty() || !moved) {
            return Ok(());
        }
        Err(REMOTE_COMMAND.to_string())
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Change {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub separate: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spend_limit: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub schedules: Option<Vec<Schedule>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paused: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blocks: Option<Vec<Block>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edges: Option<Vec<Edge>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub test: Option<String>,
}

impl Change {
    pub fn onto(self, mut draft: Draft) -> Draft {
        fn put<T>(slot: &mut T, value: Option<T>) {
            if let Some(value) = value {
                *slot = value;
            }
        }
        put(&mut draft.name, self.name);
        put(&mut draft.schedules, self.schedules);
        put(&mut draft.paused, self.paused);
        put(&mut draft.plan.folder, self.folder);
        put(&mut draft.plan.separate, self.separate);
        put(&mut draft.plan.spend_limit, self.spend_limit);
        put(&mut draft.plan.blocks, self.blocks);
        put(&mut draft.plan.edges, self.edges);
        if let Some(test) = self.test {
            for block in &mut draft.plan.blocks {
                if let Work::Test { command } = &mut block.work {
                    *command = test.clone();
                }
            }
        }
        draft
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RunBrief {
    pub id: u64,
    pub at: u64,
    pub ended: Option<u64>,
    pub state: RunState,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub why: String,
    pub done: usize,
    pub of: usize,
    pub spent: u64,
    #[serde(default)]
    pub active: Vec<u32>,
    #[serde(default)]
    pub asking: Option<u32>,
    #[serde(default)]
    pub interrupted: bool,
}

impl RunBrief {
    pub fn of(run: &Run) -> Self {
        let asking = run.asking();
        RunBrief {
            id: run.id,
            at: run.at,
            ended: run.ended,
            state: run.state,
            why: run.why.clone(),
            done: run.steps.iter().filter(|step| step.state.settled()).count(),
            of: run.steps.len(),
            spent: run.spent,
            active: run.steps.iter().filter(|step| step.state.active()).map(|step| step.block).collect(),
            asking: asking.map(|step| step.block),
            interrupted: asking.is_some_and(|step| step.state == StepState::Interrupted),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub id: u64,
    pub name: String,
    pub run: Option<RunBrief>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FlowView {
    #[serde(flatten)]
    pub flow: Flow,
    pub run: Option<RunBrief>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Flow {
    pub id: u64,
    #[serde(flatten)]
    pub draft: Draft,
    #[serde(default)]
    pub next_due: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum StepState {
    #[default]
    Pending,
    Starting,
    Running,
    Waiting,
    Interrupted,
    Passed,
    Failed,
    Skipped,
}

impl StepState {
    pub fn active(self) -> bool {
        matches!(self, StepState::Starting | StepState::Running | StepState::Waiting | StepState::Interrupted)
    }

    pub fn settled(self) -> bool {
        matches!(self, StepState::Passed | StepState::Failed | StepState::Skipped)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Step {
    pub block: u32,
    pub state: StepState,
    pub tries: u32,
    pub at: Option<u64>,
    pub ended: Option<u64>,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub note: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub said: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub feedback: String,
    pub agent: Option<AgentId>,
    pub cost: u64,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub unpriced: bool,
    pub earlier_cost: u64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub agents: Vec<(AgentId, u64)>,
}

impl Step {
    pub fn spent(&self) -> u64 {
        self.earlier_cost + self.cost + self.agents.iter().map(|(_, cost)| cost).sum::<u64>()
    }

    pub fn charge(&mut self, agent: AgentId, cost: u64, unpriced: bool) {
        match self.agents.iter_mut().find(|(known, _)| *known == agent) {
            Some(entry) => entry.1 = entry.1.max(cost),
            None => self.agents.push((agent, cost)),
        }
        self.unpriced |= unpriced;
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RunState {
    #[default]
    Running,
    Done,
    Failed,
    Stopped,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum What {
    Started,
    Began,
    Passed,
    Failed,
    WentBack,
    Asked,
    Approved,
    Denied,
    Interrupted,
    Again,
    Done,
    Broke,
    Stopped,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Happened {
    pub at: u64,
    pub what: What,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub block: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<u32>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub note: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Run {
    pub id: u64,
    pub flow: u64,
    pub at: u64,
    pub ended: Option<u64>,
    pub state: RunState,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub why: String,
    pub input: String,
    pub scheduled: bool,
    pub plan: Plan,
    pub steps: Vec<Step>,
    pub loops: Vec<u8>,
    pub cwd: Option<PathBuf>,
    pub worktree: Option<Worktree>,
    pub spent: u64,
    pub log: Vec<Happened>,
}

impl Run {
    pub fn active(&self) -> bool {
        self.state == RunState::Running
    }

    pub fn step(&self, block: u32) -> Option<&Step> {
        self.steps.iter().find(|step| step.block == block)
    }

    pub fn step_mut(&mut self, block: u32) -> Option<&mut Step> {
        self.steps.iter_mut().find(|step| step.block == block)
    }

    pub fn agents(&self) -> impl Iterator<Item = AgentId> + '_ {
        self.steps.iter().flat_map(|step| step.agent.into_iter().chain(step.agents.iter().map(|(agent, _)| *agent)))
    }

    pub fn asking(&self) -> Option<&Step> {
        self.steps.iter().find(|step| matches!(step.state, StepState::Waiting | StepState::Interrupted))
    }

    pub fn tell(&mut self, at: u64, what: What, block: Option<u32>, note: &str) {
        self.log.push(Happened { at, what, block, to: None, note: clipped(note, MAX_NOTE_CHARS) });
        let excess = self.log.len().saturating_sub(MAX_LOG);
        self.log.drain(..excess);
    }
}

pub fn can_judge(kind: AgentKind) -> bool {
    matches!(kind, AgentKind::Claude | AgentKind::Codex)
}

pub fn clipped(text: &str, limit: usize) -> String {
    let text = text.trim();
    if text.chars().count() <= limit {
        return text.to_string();
    }
    let mut kept: String = text.chars().take(limit.saturating_sub(1)).collect();
    kept.push('…');
    kept
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default)]
pub struct Flows {
    flows: Vec<Flow>,
    next: u64,
}

impl Flows {
    pub fn all(&self) -> &[Flow] {
        &self.flows
    }

    pub fn find(&self, id: u64) -> Option<&Flow> {
        self.flows.iter().find(|flow| flow.id == id)
    }

    fn free_name(&self, name: &str, id: Option<u64>) -> Result<(), String> {
        let name = name.to_lowercase();
        let taken = self.flows.iter().any(|flow| Some(flow.id) != id && flow.draft.name.to_lowercase() == name);
        if taken { Err(TAKEN.to_string()) } else { Ok(()) }
    }

    pub fn add(&mut self, draft: &Draft, now: u64, offset: Offset) -> Result<u64, String> {
        let draft = draft.cleaned();
        draft.check()?;
        self.free_name(&draft.name, None)?;
        if self.flows.len() >= MAX_FLOWS {
            return Err(TOO_MANY.to_string());
        }
        self.next = self.next.max(self.flows.iter().map(|flow| flow.id).max().unwrap_or(0)) + 1;
        let next_due = due(&draft, now, offset);
        self.flows.push(Flow { id: self.next, draft, next_due, created_at: now, updated_at: now });
        Ok(self.next)
    }

    pub fn update(&mut self, id: u64, draft: &Draft, now: u64, offset: Offset) -> Result<(), String> {
        let draft = draft.cleaned();
        draft.check()?;
        self.free_name(&draft.name, Some(id))?;
        let flow = self.flows.iter_mut().find(|flow| flow.id == id).ok_or(UNKNOWN)?;
        if flow.draft.schedules != draft.schedules || flow.draft.paused != draft.paused {
            flow.next_due = due(&draft, now, offset);
        }
        flow.draft = draft;
        flow.updated_at = now;
        Ok(())
    }

    fn remove(&mut self, id: u64) -> Result<(), String> {
        let before = self.flows.len();
        self.flows.retain(|flow| flow.id != id);
        if self.flows.len() == before { Err(UNKNOWN.to_string()) } else { Ok(()) }
    }

    pub fn any_due(&self, now: u64) -> bool {
        self.flows.iter().any(|flow| flow.next_due.is_some_and(|due| due <= now))
    }

    pub fn any_scheduled(&self) -> bool {
        self.flows.iter().any(|flow| flow.next_due.is_some())
    }

    pub fn take_due(&mut self, now: u64, offset: Offset) -> Vec<u64> {
        let mut taken = Vec::new();
        for flow in &mut self.flows {
            let Some(was) = flow.next_due.filter(|due| *due <= now) else { continue };
            flow.next_due = flow.draft.schedules.iter().map(|schedule| schedule.after(was, now, offset)).min();
            if now - was <= ON_TIME_MS {
                taken.push(flow.id);
            }
        }
        taken
    }
}

fn due(draft: &Draft, now: u64, offset: Offset) -> Option<u64> {
    if draft.paused {
        return None;
    }
    draft.schedules.iter().map(|schedule| schedule.first(now, offset)).min()
}

fn dir(home: &Home) -> PathBuf {
    home.root().join(DIR)
}

pub fn path(home: &Home) -> PathBuf {
    dir(home).join(FILE)
}

pub fn runs_path(home: &Home, flow: u64) -> PathBuf {
    dir(home).join(format!("runs-{flow}.json"))
}

pub fn test_log(home: &Home, flow: u64, block: u32) -> PathBuf {
    dir(home).join(format!("test-{flow}-{block}.log"))
}

pub fn stamp(path: &Path) -> Stamp {
    let meta = std::fs::metadata(path).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}

fn locked(home: &Home) -> Result<Presence, String> {
    create_private_dir(&dir(home)).map_err(|err| err.to_string())?;
    relay::lock_for(&dir(home).join(LOCK_FILE), LOCK_WAIT).map_err(|err| err.to_string())
}

pub fn hold_engine(home: &Home) -> io::Result<Presence> {
    create_private_dir(&dir(home))?;
    relay::lock_for(&dir(home).join(ENGINE_FILE), Duration::ZERO)
}

pub fn load(home: &Home) -> Flows {
    fsutil::read_json_opt::<Flows>(&path(home)).ok().flatten().unwrap_or_default()
}

pub fn runs(home: &Home, flow: u64) -> Vec<Run> {
    fsutil::read_json_opt::<Vec<Run>>(&runs_path(home, flow)).ok().flatten().unwrap_or_default()
}

fn write<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    fsutil::write_json_atomic(path, value).map_err(|err| format!("could not keep the flows: {err}"))
}

pub fn edit<T>(home: &Home, change: impl FnOnce(&mut Flows) -> Result<T, String>) -> Result<T, String> {
    let _shared = locked(home)?;
    let before = load(home);
    let mut flows = before.clone();
    let made = change(&mut flows)?;
    if flows != before {
        write(&path(home), &flows)?;
    }
    Ok(made)
}

pub fn edit_run<T>(home: &Home, flow: u64, change: impl FnOnce(&mut Run) -> Result<T, String>) -> Result<T, String> {
    let _shared = locked(home)?;
    let mut list = runs(home, flow);
    let run = list.first_mut().filter(|run| run.active()).ok_or(NO_RUN)?;
    let before = run.clone();
    let made = change(run)?;
    if *run != before {
        write(&runs_path(home, flow), &list)?;
    }
    Ok(made)
}

pub fn save(home: &Home, id: Option<u64>, draft: &Draft, now: u64, offset: Offset) -> Result<u64, String> {
    match id {
        None => edit(home, |flows| flows.add(draft, now, offset)),
        Some(id) => edit(home, |flows| flows.update(id, draft, now, offset).map(|()| id)),
    }
}

pub fn delete(home: &Home, id: u64) -> Result<(), String> {
    let past = edit(home, |flows| {
        let past = runs(home, id);
        if past.first().is_some_and(Run::active) {
            return Err(RUNNING.to_string());
        }
        flows.remove(id)?;
        Ok(past)
    })?;
    let _ = fsutil::remove_file_if_exists(&runs_path(home, id));
    let blocks: HashSet<u32> = past.iter().flat_map(|run| &run.steps).map(|step| step.block).collect();
    for block in blocks {
        let _ = fsutil::remove_file_if_exists(&test_log(home, id, block));
    }
    Ok(())
}

pub fn begin(home: &Home, id: u64, input: &str, scheduled: bool, now: u64) -> Result<Run, String> {
    let input = input.trim();
    if input.chars().count() > MAX_INPUT_CHARS {
        return Err(INPUT_TOO_LONG.to_string());
    }
    let _shared = locked(home)?;
    let flows = load(home);
    let flow = flows.find(id).ok_or(UNKNOWN)?;
    flow.draft.check()?;
    let mut list = runs(home, id);
    if list.first().is_some_and(Run::active) {
        return Err(ALREADY.to_string());
    }
    let run = progress::begun(list.first().map_or(0, |run| run.id) + 1, flow, input, scheduled, now);
    list.insert(0, run.clone());
    list.truncate(MAX_RUNS);
    write(&runs_path(home, id), &list)?;
    Ok(run)
}

pub fn stop(home: &Home, id: u64, now: u64) -> Result<Run, String> {
    edit_run(home, id, |run| {
        let before = run.clone();
        progress::finish(run, RunState::Stopped, "", now);
        Ok(before)
    })
}

pub fn answer(home: &Home, id: u64, block: u32, allow: bool, note: &str, now: u64) -> Result<(), String> {
    edit_run(home, id, |run| {
        if progress::answer(run, block, allow, note, now) { Ok(()) } else { Err(NOT_ASKING.to_string()) }
    })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    const NOW: u64 = 1_790_000_000_000;

    pub(crate) fn agent(id: u32) -> Block {
        Block {
            id,
            name: String::new(),
            x: 0,
            y: 0,
            work: Work::Agent {
                who: AgentKind::Claude,
                model: None,
                autonomy: Autonomy::FolderOnly,
                task: "fix it".into(),
                judges: false,
            },
        }
    }

    pub(crate) fn block(id: u32, work: Work) -> Block {
        Block { id, name: String::new(), x: 0, y: 0, work }
    }

    pub(crate) fn test(id: u32) -> Block {
        block(id, Work::Test { command: "cargo test".into() })
    }

    pub(crate) fn edge(from: u32, to: u32) -> Edge {
        Edge { from, to, on: On::Passed, times: None }
    }

    pub(crate) fn back(from: u32, to: u32, times: u8) -> Edge {
        Edge { from, to, on: On::Failed, times: Some(times) }
    }

    pub(crate) fn plan(blocks: Vec<Block>, edges: Vec<Edge>) -> Plan {
        Plan { folder: "/w".into(), separate: true, spend_limit: 5_000_000, blocks, edges }
    }

    fn draft(name: &str, plan: Plan) -> Draft {
        Draft { name: name.into(), plan, ..Draft::default() }
    }

    pub(crate) fn scratch(name: &str) -> (PathBuf, Home) {
        let dir = std::env::temp_dir().join(format!(
            "octo-flows-{name}-{}-{}",
            std::process::id(),
            crate::util::to_hex(&crate::util::random_bytes::<6>().unwrap())
        ));
        let home = Home::at(&dir);
        home.ensure().unwrap();
        (dir, home)
    }

    #[test]
    fn a_step_that_goes_back_needs_a_limit_and_every_flow_needs_a_spending_limit() {
        let fix = plan(vec![agent(1), test(2)], vec![edge(1, 2), back(2, 1, 3)]);
        assert_eq!(fix.check(), Ok(()));
        let free = plan(vec![agent(1), test(2)], vec![edge(1, 2), Edge { times: None, ..back(2, 1, 3) }]);
        assert_eq!(free.check(), Err(FREE_LOOP.into()));
        let zero = plan(vec![agent(1), test(2)], vec![edge(1, 2), back(2, 1, 0)]);
        assert_eq!(zero.check(), Err(FREE_LOOP.into()));
        let ahead = plan(vec![agent(1), test(2)], vec![Edge { times: Some(2), ..edge(1, 2) }]);
        assert_eq!(ahead.check(), Err(NOT_BACK.into()));
        let broke = Plan { spend_limit: 0, ..fix };
        assert_eq!(broke.check(), Err(NO_LIMIT.into()));
    }

    #[test]
    fn what_cannot_be_metered_merged_or_reached_is_refused_before_it_runs() {
        let mut grok = agent(1);
        if let Work::Agent { who, .. } = &mut grok.work {
            *who = AgentKind::Grok;
        }
        assert!(plan(vec![grok], vec![]).check().unwrap_err().contains(UNMETERED));
        let merge = || block(2, Work::Merge);
        let in_place = Plan { separate: false, ..plan(vec![agent(1), merge()], vec![edge(1, 2)]) };
        assert_eq!(in_place.check(), Err(MERGE_IN_PLACE.into()));
        assert_eq!(plan(vec![agent(1)], vec![edge(1, 9)]).check(), Err(LOOSE_EDGE.into()));
        assert_eq!(plan(vec![agent(1), agent(1)], vec![]).check(), Err(REPEATED_BLOCK.into()));
    }

    #[test]
    fn a_command_cannot_be_written_or_moved_from_another_device() {
        let local = draft("a", plan(vec![test(1)], vec![]));
        assert_eq!(local.refuse_remote_commands(None), Err(REMOTE_COMMAND.into()));
        let mut flows = Flows::default();
        let id = flows.add(&local, NOW, &|_| 0).unwrap();
        let kept = flows.find(id).unwrap();
        assert_eq!(Draft { name: "b".into(), ..local.clone() }.refuse_remote_commands(Some(kept)), Ok(()));
        let mut other = local.clone();
        other.plan.blocks = vec![block(1, Work::Test { command: "rm -rf /".into() })];
        assert_eq!(other.refuse_remote_commands(Some(kept)), Err(REMOTE_COMMAND.into()));
        let mut moved = local.clone();
        moved.plan.folder = "/other".into();
        assert_eq!(moved.refuse_remote_commands(Some(kept)), Err(REMOTE_COMMAND.into()));
        assert_eq!(draft("c", plan(vec![agent(1)], vec![])).refuse_remote_commands(None), Ok(()));
    }

    #[test]
    fn a_flow_runs_once_at_a_time_and_a_run_keeps_the_drawing_it_started_with() {
        let (dir, home) = scratch("once");
        let id = save(&home, None, &draft("fix", plan(vec![agent(1)], vec![])), NOW, &|_| 0).unwrap();
        let run = begin(&home, id, " the cart ", false, NOW).unwrap();
        assert_eq!((run.id, run.input.as_str()), (1, "the cart"));
        assert_eq!(begin(&home, id, "", false, NOW).unwrap_err(), ALREADY);
        assert_eq!(delete(&home, id).unwrap_err(), RUNNING);
        save(&home, Some(id), &draft("fix", plan(vec![agent(1), test(2)], vec![edge(1, 2)])), NOW, &|_| 0).unwrap();
        assert_eq!(runs(&home, id)[0].plan.blocks.len(), 1);
        stop(&home, id, NOW + 5).unwrap();
        assert_eq!(runs(&home, id)[0].state, RunState::Stopped);
        assert_eq!(stop(&home, id, NOW).unwrap_err(), NO_RUN);
        assert_eq!(begin(&home, id, "", false, NOW).unwrap().plan.blocks.len(), 2);
        stop(&home, id, NOW).unwrap();
        for _ in 0..MAX_RUNS + 3 {
            begin(&home, id, "", false, NOW).unwrap();
            stop(&home, id, NOW).unwrap();
        }
        assert_eq!(runs(&home, id).len(), MAX_RUNS, "the history stays bounded");
        delete(&home, id).unwrap();
        assert!(runs(&home, id).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_one_process_runs_the_flows() {
        let (dir, home) = scratch("engine");
        let held = hold_engine(&home).unwrap();
        assert!(hold_engine(&home).is_err());
        drop(held);
        assert!(hold_engine(&home).is_ok());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_schedule_starts_a_flow_once_and_a_paused_one_never() {
        let mut flows = Flows::default();
        let mut nightly = draft("nightly", plan(vec![test(1)], vec![]));
        nightly.schedules = vec![Schedule::Every { hours: 1 }];
        let id = flows.add(&nightly, NOW, &|_| 0).unwrap();
        let due = flows.find(id).unwrap().next_due.unwrap();
        assert!(flows.take_due(due - 1, &|_| 0).is_empty());
        assert_eq!(flows.take_due(due, &|_| 0), [id]);
        assert!(flows.take_due(due, &|_| 0).is_empty());
        flows.update(id, &Draft { paused: true, ..nightly }, NOW, &|_| 0).unwrap();
        assert!(!flows.any_scheduled());
    }

    #[test]
    fn a_block_reads_the_same_from_the_screens_and_the_file() {
        let text = r#"{"id":1,"name":"","x":4,"y":8,"kind":"agent","agent":"claude","model":null,"autonomy":"folderOnly","task":"go","judges":false}"#;
        let read: Block = serde_json::from_str(text).unwrap();
        assert_eq!(serde_json::to_value(&read).unwrap(), serde_json::from_str::<serde_json::Value>(text).unwrap());
        let spent: Block =
            serde_json::from_str(r#"{"id":2,"kind":"condition","check":{"when":"spent","over":5}}"#).unwrap();
        assert_eq!(spent.work, Work::Condition { check: Check::Spent { over: 5 } });
        assert!(serde_json::from_str::<Block>(r#"{"id":3,"kind":"merge"}"#).is_ok());
    }
}
