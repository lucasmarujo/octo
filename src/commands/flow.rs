use std::io::{self, Read};
use std::path::{Path, PathBuf};

use clap::{Args, Subcommand};

use super::bot::{BotSchedules, on_off, usd_micros};
use super::local::Local;
use super::{Place, Request};
use crate::flows::{Change, Plan, Work, ready};
use crate::pwa::protocol::PhoneMsg;

const STDIN: &str = "-";
const MAX_FILE_BYTES: u64 = 1_048_576;

#[derive(Args, Debug, PartialEq, Eq)]
pub struct FlowAdd {
    name: String,
    #[arg(long, value_name = "ID", conflicts_with = "file", help = "Start from a ready flow (see flow ready)")]
    ready: Option<String>,
    #[arg(long, value_name = "PATH", help = "Read the blocks and connections from a JSON file, or - for stdin")]
    file: Option<PathBuf>,
    #[command(flatten)]
    options: FlowOptions,
}

#[derive(Args, Debug, PartialEq, Eq)]
pub struct FlowEdit {
    id: u64,
    #[arg(long)]
    name: Option<String>,
    #[arg(long, value_name = "PATH", help = "Read the blocks and connections from a JSON file, or - for stdin")]
    file: Option<PathBuf>,
    #[arg(long, conflicts_with_all = ["daily", "weekdays", "every"], help = "Run only by hand")]
    no_schedules: bool,
    #[command(flatten)]
    options: FlowOptions,
}

#[derive(Args, Debug, Default, PartialEq, Eq)]
pub struct FlowOptions {
    #[arg(short = 'C', long = "cwd", alias = "folder", help = "Folder the flow works in")]
    folder: Option<PathBuf>,
    #[arg(long, value_parser = on_off, action = clap::ArgAction::Set, help = "Work in a separate folder (a git worktree): on or off")]
    separate: Option<bool>,
    #[arg(long, value_name = "USD", value_parser = usd_micros, help = "Spending limit of each run in dollars, for example 5")]
    limit: Option<u64>,
    #[arg(long, value_name = "COMMAND", help = "Command that every test block runs")]
    test: Option<String>,
    #[arg(long, value_parser = on_off, action = clap::ArgAction::Set, help = "Let its schedules start it: on or off")]
    scheduled: Option<bool>,
    #[command(flatten)]
    schedules: BotSchedules,
}

impl FlowOptions {
    fn change(self, place: Place, plan: Option<Plan>) -> io::Result<Change> {
        let schedules = self.schedules.schedules();
        let mut change = Change {
            schedules: (!schedules.is_empty()).then_some(schedules),
            paused: self.scheduled.map(|on| !on),
            ..Change::default()
        };
        if let Some(plan) = plan {
            change.folder = Some(plan.folder).filter(|folder| !folder.is_empty());
            change.separate = Some(plan.separate);
            change.spend_limit = Some(plan.spend_limit).filter(|limit| *limit > 0);
            change.blocks = Some(plan.blocks);
            change.edges = Some(plan.edges);
        }
        if let Some(folder) = self.folder {
            change.folder = Some(place.absolute(&folder)?);
        }
        change.separate = self.separate.or(change.separate);
        change.spend_limit = self.limit.or(change.spend_limit);
        change.test = self.test;
        Ok(change)
    }
}

fn plan_in(path: &Path) -> io::Result<Plan> {
    let mut text = String::new();
    if path == Path::new(STDIN) {
        io::stdin().take(MAX_FILE_BYTES).read_to_string(&mut text)?;
    } else {
        std::fs::File::open(path)?.take(MAX_FILE_BYTES).read_to_string(&mut text)?;
    }
    let value: serde_json::Value = serde_json::from_str(&text).map_err(invalid)?;
    let value = match value {
        serde_json::Value::Array(replies) => replies.into_iter().next().unwrap_or_default(),
        value => value,
    };
    let plan = value.get("flow").cloned().unwrap_or(value);
    serde_json::from_value(plan).map_err(invalid)
}

fn invalid(err: serde_json::Error) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, format!("that is not a flow: {err}"))
}

fn ready_plan(id: &str) -> io::Result<Plan> {
    let ready = ready::list();
    let known: Vec<&str> = ready.iter().map(|flow| flow.id.as_str()).collect();
    let missing = format!("there is no ready flow {id}; use one of {}", known.join(", "));
    ready
        .iter()
        .find(|flow| flow.id == id)
        .map(|flow| flow.plan.clone())
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, missing))
}

#[derive(Subcommand, Debug, PartialEq, Eq)]
pub enum FlowCommand {
    #[command(about = "List the flows and how each last run went")]
    List,
    #[command(about = "Show the blocks of a flow and what happened in a run")]
    Show {
        id: u64,
        #[arg(long, help = "Which run (defaults to the last one)")]
        run: Option<u64>,
    },
    #[command(about = "List the ready flows you can start from")]
    Ready,
    #[command(about = "Create a flow from a ready one or from a JSON file")]
    Add(FlowAdd),
    #[command(about = "Change a flow; only what you give changes")]
    Edit(FlowEdit),
    #[command(about = "Delete a flow and its history")]
    Rm { id: u64 },
    #[command(about = "Run a flow; it moves on while Octo is open")]
    Run {
        id: u64,
        #[arg(help = "What this run is about, given to its agents")]
        about: Vec<String>,
        #[arg(long, help = "Stay here and run it to the end, even with Octo closed")]
        wait: bool,
    },
    #[command(about = "Stop the run of a flow and the agents working in it")]
    Stop { id: u64 },
    #[command(about = "Answer a step that is waiting for you: yes goes on (or runs it again), no does not")]
    Answer {
        id: u64,
        #[arg(help = "Number of the block (see flow show)")]
        block: u32,
        #[arg(
            long,
            conflicts_with = "no",
            required_unless_present = "no",
            help = "Go on, or run an interrupted step again"
        )]
        yes: bool,
        #[arg(long, help = "Do not go on; an interrupted run stops")]
        no: bool,
        #[arg(long, default_value = "", help = "A note for the next steps")]
        note: String,
    },
}

impl FlowCommand {
    pub fn request(self, place: Place) -> io::Result<Request> {
        Ok(Request::Message(match self {
            FlowCommand::List => PhoneMsg::Flows,
            FlowCommand::Show { id, run } => PhoneMsg::Flow { id, run },
            FlowCommand::Ready => PhoneMsg::ReadyFlows,
            FlowCommand::Add(add) => {
                let plan = match (&add.ready, &add.file) {
                    (Some(id), _) => ready_plan(id)?,
                    (_, Some(path)) => plan_in(path)?,
                    _ => {
                        return Err(io::Error::new(
                            io::ErrorKind::InvalidInput,
                            "choose --ready <id> or --file <path>",
                        ));
                    }
                };
                let mut change = add.options.change(place, Some(plan))?;
                if change.folder.is_none() {
                    change.folder = Some(place.folder(&None)?);
                }
                change.name = Some(add.name);
                PhoneMsg::SaveFlow { flow: change }
            }
            FlowCommand::Edit(edit) => {
                let plan = edit.file.as_deref().map(plan_in).transpose()?;
                let mut change = edit.options.change(place, plan)?;
                change.name = edit.name;
                if edit.no_schedules {
                    change.schedules = Some(Vec::new());
                }
                PhoneMsg::UpdateFlow { id: edit.id, flow: change }
            }
            FlowCommand::Rm { id } => PhoneMsg::DeleteFlow { id },
            FlowCommand::Run { id, about, wait: true } => {
                return Ok(Request::Local(Local::RunFlow { id, about: about.join(" ") }));
            }
            FlowCommand::Run { id, about, wait: false } => PhoneMsg::RunFlow { id, about: about.join(" ") },
            FlowCommand::Stop { id } => PhoneMsg::StopFlow { id },
            FlowCommand::Answer { id, block, yes, note, .. } => PhoneMsg::AnswerFlow { id, block, allow: yes, note },
        }))
    }
}

pub fn describe(work: &Work) -> String {
    match work {
        Work::Agent { who, model, .. } => match model {
            Some(model) => format!("{} · {model}", who.label()),
            None => who.label().to_string(),
        },
        Work::Bot { bot, .. } => format!("bot {bot}"),
        Work::Test { command } => format!("test: {command}"),
        Work::Condition { .. } => "if / else".to_string(),
        Work::You { .. } => "you".to_string(),
        Work::Merge => "merge".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_flow_read_from_a_file_is_the_one_show_prints() {
        let dir = std::env::temp_dir().join(format!("octo-flow-file-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let plan = ready_plan("ask-before-merging").unwrap();
        let bare = dir.join("bare.json");
        std::fs::write(&bare, serde_json::to_string(&plan).unwrap()).unwrap();
        assert_eq!(plan_in(&bare).unwrap(), plan);
        let shown = dir.join("shown.json");
        std::fs::write(&shown, serde_json::json!([{ "type": "flow", "flow": plan }]).to_string()).unwrap();
        assert_eq!(plan_in(&shown).unwrap(), plan);
        assert!(ready_plan("nope").unwrap_err().to_string().contains("fix-until-it-passes"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
