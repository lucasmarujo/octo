use serde::{Deserialize, Serialize};

use crate::bots::Autonomy;
use crate::flows::{Block, Edge, On, Plan, Work};
use crate::model::AgentKind;

const LEFT: i32 = 160;
const RIGHT: i32 = 460;
const CENTER: i32 = 310;
const TOP: i32 = 28;
const ROW: i32 = 104;
const LIMIT: u64 = 5_000_000;
const TRIES: u8 = 3;

const FIX: &str =
    "Do what the flow was asked. Find the cause, make the smallest change that solves it and add a test for it.";
const REVIEW: &str = "Review the change in this folder. Look for bugs, missing tests and anything that breaks what already worked. Do not edit files. It passes when nothing serious is wrong.";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Ready {
    pub id: String,
    pub name: String,
    pub about: String,
    pub plan: Plan,
}

fn block(id: u32, x: i32, row: i32, work: Work) -> Block {
    Block { id, name: String::new(), x, y: TOP + ROW * row, work }
}

fn agent(who: AgentKind, autonomy: Autonomy, task: &str, judges: bool) -> Work {
    Work::Agent { who, model: None, autonomy, task: task.to_string(), judges }
}

fn next(from: u32, to: u32) -> Edge {
    Edge { from, to, on: On::Passed, times: None }
}

fn again(from: u32, to: u32) -> Edge {
    Edge { from, to, on: On::Failed, times: Some(TRIES) }
}

fn plan(blocks: Vec<Block>, edges: Vec<Edge>) -> Plan {
    Plan { folder: String::new(), separate: true, spend_limit: LIMIT, blocks, edges }
}

pub fn list() -> Vec<Ready> {
    let writer = || agent(AgentKind::Claude, Autonomy::FolderOnly, FIX, false);
    let reviewer = || agent(AgentKind::Codex, Autonomy::AskBefore, REVIEW, true);
    let tests = || Work::Test { command: String::new() };
    let you = || Work::You { question: String::new() };
    let ready = |id: &str, name: &str, about: &str, plan: Plan| Ready {
        id: id.to_string(),
        name: name.to_string(),
        about: about.to_string(),
        plan,
    };
    vec![
        ready(
            "fix-until-it-passes",
            "Fix until it passes",
            "An agent fixes. The test checks. If it fails, it tries again.",
            plan(vec![block(1, CENTER, 0, writer()), block(2, CENTER, 1, tests())], vec![next(1, 2), again(2, 1)]),
        ),
        ready(
            "cross-review",
            "Cross review",
            "One agent writes. Another, from another brand, reviews.",
            plan(vec![block(1, CENTER, 0, writer()), block(2, CENTER, 1, reviewer())], vec![next(1, 2), again(2, 1)]),
        ),
        ready(
            "ask-before-merging",
            "Ask before merging",
            "Nothing enters the project without your yes.",
            plan(
                vec![
                    block(1, CENTER, 0, writer()),
                    block(2, LEFT, 1, tests()),
                    block(3, RIGHT, 1, reviewer()),
                    block(4, CENTER, 2, you()),
                    block(5, CENTER, 3, Work::Merge),
                ],
                vec![next(1, 2), next(1, 3), next(2, 4), next(3, 4), next(4, 5), again(2, 1)],
            ),
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flows::Draft;

    #[test]
    fn a_ready_flow_only_misses_its_folder_and_its_test_command() {
        let ready = list();
        assert_eq!(ready.len(), 3);
        for one in ready {
            let mut draft = Draft { name: one.name, plan: one.plan, ..Draft::default() };
            draft.plan.folder = "/w".into();
            for block in &mut draft.plan.blocks {
                if let Work::Test { command } = &mut block.work {
                    *command = "cargo test".into();
                }
            }
            assert_eq!(draft.check(), Ok(()), "{}", one.id);
        }
    }
}
