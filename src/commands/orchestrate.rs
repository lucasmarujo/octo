use std::io;
use std::path::PathBuf;

use clap::{Args, Subcommand};

use super::{Request, agent_kind, text_file};
use crate::model::AgentKind;
use crate::orchestrator::settings::{ProjectChange, SettingsChange};
use crate::orchestrator::{ActivityFilter, ActivityKind, How, Mode, UserAnswer};
use crate::pwa::protocol::PhoneMsg;

const NONE: &str = "none";
const NOTHING_TO_SAVE: &str = "give the instructions as text or with --file";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OrNone<T>(Option<T>);

fn mode(text: &str) -> Result<Mode, String> {
    match text {
        "observe" => Ok(Mode::Observe),
        "moderate" => Ok(Mode::Moderate),
        "bypass" => Ok(Mode::Bypass),
        _ => Err("mode must be observe, moderate or bypass".to_string()),
    }
}

fn how(text: &str) -> Result<How, String> {
    match text {
        "suggestion" => Ok(How::Suggestion),
        "text" => Ok(How::Text),
        "keys" => Ok(How::Keys),
        "allow" => Ok(How::Allow),
        "dismiss" => Ok(How::Dismiss),
        _ => Err("use suggestion, text, keys, allow or dismiss".to_string()),
    }
}

fn activity_kind(text: &str) -> Result<ActivityKind, String> {
    match text {
        "allowed" => Ok(ActivityKind::Allowed),
        "replied" => Ok(ActivityKind::Replied),
        "denied" => Ok(ActivityKind::Denied),
        "asked" => Ok(ActivityKind::Asked),
        _ => Err("use allowed, replied, denied or asked".to_string()),
    }
}

fn kind_or_none(text: &str) -> Result<OrNone<AgentKind>, String> {
    if text == NONE { Ok(OrNone(None)) } else { agent_kind(text).map(|kind| OrNone(Some(kind))) }
}

fn text_or_none(text: &str) -> Result<OrNone<String>, String> {
    Ok(OrNone((text != NONE).then(|| text.to_string())))
}

#[derive(Args, Debug, PartialEq, Eq)]
pub struct SetArgs {
    #[arg(long, help = "Turn the orchestrator on or off")]
    enabled: Option<bool>,
    #[arg(long, value_parser = mode, help = "observe, moderate or bypass")]
    mode: Option<Mode>,
    #[arg(
        short = 'C',
        long = "cwd",
        alias = "project",
        value_name = "PATH",
        help = "A project whose mode to set (with --project-mode) or reset"
    )]
    project: Option<String>,
    #[arg(long, value_parser = mode, requires = "project", help = "Mode for --project (leave out to reset it)")]
    project_mode: Option<Mode>,
    #[arg(long, value_parser = kind_or_none, help = "Primary engine, or none")]
    primary: Option<OrNone<AgentKind>>,
    #[arg(long, value_parser = kind_or_none, help = "Secondary engine, or none")]
    secondary: Option<OrNone<AgentKind>>,
    #[arg(long, value_parser = text_or_none, help = "Model of the primary engine, or none")]
    primary_model: Option<OrNone<String>>,
    #[arg(long, value_parser = text_or_none, help = "Model of the secondary engine, or none")]
    secondary_model: Option<OrNone<String>>,
}

impl SetArgs {
    fn change(self) -> SettingsChange {
        SettingsChange {
            enabled: self.enabled,
            mode: self.mode,
            project: self.project.map(|path| ProjectChange { path, mode: self.project_mode }),
            primary: self.primary.map(|choice| choice.0),
            secondary: self.secondary.map(|choice| choice.0),
            primary_model: self.primary_model.map(|choice| choice.0),
            secondary_model: self.secondary_model.map(|choice| choice.0),
        }
    }
}

#[derive(Subcommand, Debug, PartialEq, Eq)]
pub enum InstructionsCommand {
    #[command(about = "Show Octo's instructions")]
    Show {
        #[arg(
            short = 'C',
            long = "cwd",
            alias = "project",
            value_name = "PATH",
            help = "A project's instructions instead of the general ones"
        )]
        project: Option<String>,
    },
    #[command(about = "Replace Octo's instructions")]
    Save {
        #[arg(
            short = 'C',
            long = "cwd",
            alias = "project",
            value_name = "PATH",
            help = "A project's instructions instead of the general ones"
        )]
        project: Option<String>,
        #[arg(long, value_name = "PATH", conflicts_with = "text", help = "Read the instructions from a file")]
        file: Option<PathBuf>,
        #[arg(trailing_var_arg = true)]
        text: Vec<String>,
    },
}

#[derive(Subcommand, Debug, PartialEq, Eq)]
pub enum OrchestratorCommand {
    #[command(about = "Show the orchestrator: settings, engines, decisions waiting, recent activity")]
    Show,
    #[command(about = "Change the orchestrator's settings")]
    Set(SetArgs),
    #[command(about = "Answer a decision Octo is waiting on")]
    Answer {
        decision: u64,
        #[arg(value_parser = how, help = "suggestion, text, keys, allow or dismiss")]
        how: How,
        #[arg(long)]
        text: Option<String>,
        #[arg(long, value_delimiter = ',', help = "Keys to type, separated by commas")]
        keys: Option<Vec<String>>,
        #[arg(long, help = "A rule for Octo to remember")]
        remember: Option<String>,
    },
    #[command(about = "Talk to Octo")]
    Chat {
        #[arg(required = true, trailing_var_arg = true)]
        text: Vec<String>,
    },
    #[command(about = "Clear the conversation with Octo")]
    ClearChat,
    #[command(about = "Show or replace Octo's instructions")]
    Instructions {
        #[command(subcommand)]
        command: InstructionsCommand,
    },
    #[command(about = "Show what Octo did, newest first")]
    Activity {
        #[arg(long, help = "Page cursor the previous page returned")]
        before: Option<u64>,
        #[arg(long, value_parser = activity_kind, help = "Only allowed, replied, denied or asked")]
        kind: Option<ActivityKind>,
        #[arg(long, value_name = "PROJECT", help = "Only what happened in this project")]
        project: Option<String>,
        #[arg(long, value_name = "WORDS", help = "Only entries whose agent, project or text has these words")]
        search: Option<String>,
    },
}

impl OrchestratorCommand {
    pub(super) fn request(self) -> io::Result<Request> {
        let message = match self {
            OrchestratorCommand::Show => PhoneMsg::Orchestrator,
            OrchestratorCommand::Set(args) => PhoneMsg::OrchestratorSet(args.change()),
            OrchestratorCommand::Answer { decision, how, text, keys, remember } => {
                PhoneMsg::OrchestratorAnswer(UserAnswer { decision, how, text, keys, remember })
            }
            OrchestratorCommand::Chat { text } => PhoneMsg::OrchestratorChat { text: text.join(" ") },
            OrchestratorCommand::ClearChat => PhoneMsg::OrchestratorClearChat,
            OrchestratorCommand::Instructions { command: InstructionsCommand::Show { project } } => {
                PhoneMsg::OrchestratorInstructions { project }
            }
            OrchestratorCommand::Instructions { command: InstructionsCommand::Save { project, file, text } } => {
                let text = match file {
                    Some(path) => text_file(&path)?,
                    None if text.is_empty() => {
                        return Err(io::Error::new(io::ErrorKind::InvalidInput, NOTHING_TO_SAVE));
                    }
                    None => text.join(" "),
                };
                PhoneMsg::OrchestratorSaveInstructions { project, text }
            }
            OrchestratorCommand::Activity { before, kind, project, search } => {
                PhoneMsg::OrchestratorActivity { before, filter: ActivityFilter { kind, project, search } }
            }
        };
        Ok(Request::Message(message))
    }
}
