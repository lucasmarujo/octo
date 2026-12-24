use std::collections::HashSet;

use crate::flows::{Check, Edge, Flow, MAX_SAID_CHARS, On, Run, RunState, Step, StepState, What, Work, clipped};

const VERDICT: &str = "RESULT:";
const PASS: &str = "PASS";
const FAIL: &str = "FAIL";
pub const NO_VERDICT: &str = "it did not say if it passed";
pub const DENIED: &str = "you said no";

pub fn begun(id: u64, flow: &Flow, input: &str, scheduled: bool, now: u64) -> Run {
    let plan = flow.draft.plan.clone();
    let mut run = Run {
        id,
        flow: flow.id,
        at: now,
        input: input.to_string(),
        scheduled,
        steps: plan.blocks.iter().map(|block| Step { block: block.id, ..Step::default() }).collect(),
        loops: vec![0; plan.edges.len()],
        plan,
        ..Run::default()
    };
    run.tell(now, What::Started, None, input);
    run
}

pub fn finish(run: &mut Run, state: RunState, why: &str, now: u64) {
    if !run.active() {
        return;
    }
    run.state = state;
    run.why = why.to_string();
    run.ended = Some(now);
    for step in run.steps.iter_mut().filter(|step| step.state.active()) {
        step.state = StepState::Skipped;
        step.ended = Some(now);
    }
    let what = match state {
        RunState::Done => What::Done,
        RunState::Failed => What::Broke,
        RunState::Stopped | RunState::Running => What::Stopped,
    };
    run.tell(now, what, None, why);
}

pub fn conclude(run: &mut Run, block: u32, passed: bool, note: &str, said: &str, now: u64) {
    let Some(step) = run.step_mut(block).filter(|step| step.state.active()) else { return };
    step.state = if passed { StepState::Passed } else { StepState::Failed };
    step.ended = Some(now);
    step.note = clipped(note, super::MAX_NOTE_CHARS);
    step.said = clipped(said, MAX_SAID_CHARS);
    run.tell(now, if passed { What::Passed } else { What::Failed }, Some(block), note);
}

pub fn interrupt(run: &mut Run, block: u32, note: &str, now: u64) {
    let Some(step) = run.step_mut(block).filter(|step| step.state.active()) else { return };
    step.state = StepState::Interrupted;
    step.note = note.to_string();
    run.tell(now, What::Interrupted, Some(block), note);
}

pub fn answer(run: &mut Run, block: u32, allow: bool, note: &str, now: u64) -> bool {
    let Some(step) = run.step_mut(block) else { return false };
    match (step.state, allow) {
        (StepState::Waiting, true) => {
            conclude(run, block, true, "", note, now);
            if let Some(last) = run.log.last_mut() {
                last.what = What::Approved;
            }
        }
        (StepState::Waiting, false) => {
            conclude(run, block, false, if note.trim().is_empty() { DENIED } else { note }, note, now);
            if let Some(last) = run.log.last_mut() {
                last.what = What::Denied;
            }
        }
        (StepState::Interrupted, true) => {
            step.state = StepState::Pending;
            step.note = String::new();
            run.tell(now, What::Again, Some(block), "");
        }
        (StepState::Interrupted, false) => finish(run, RunState::Stopped, "", now),
        _ => return false,
    }
    true
}

pub fn verdict(said: &str) -> Option<bool> {
    said.lines().rev().find_map(|line| {
        let line = line.trim().trim_matches(['*', '`', '_', ' ']);
        let result = line.strip_prefix(VERDICT)?.trim().trim_matches(['*', '`', '_', '.', ' ']);
        match result {
            PASS => Some(true),
            FAIL => Some(false),
            _ => None,
        }
    })
}

pub fn asks_for_verdict() -> String {
    format!("When you finish, write one last line with only `{VERDICT} {PASS}` or `{VERDICT} {FAIL}`.")
}

fn is_condition(run: &Run, block: u32) -> bool {
    run.plan.block(block).is_some_and(|block| matches!(block.work, Work::Condition { .. }))
}

fn taken(run: &Run, edge: &Edge) -> Option<bool> {
    let source = run.step(edge.from)?;
    Some(match source.state {
        StepState::Passed => edge.on == On::Passed,
        StepState::Failed => {
            edge.on == On::Failed
                || (edge.times.is_none() && is_condition(run, edge.to) && !has_failed_way(run, edge.from))
        }
        StepState::Skipped => false,
        _ => return None,
    })
}

fn has_failed_way(run: &Run, block: u32) -> bool {
    run.plan.edges.iter().any(|edge| edge.from == block && edge.on == On::Failed)
}

enum Turn {
    Quiet,
    Moved,
    Over,
}

fn go_back(run: &mut Run, now: u64) -> Turn {
    let mut turn = Turn::Quiet;
    for index in 0..run.plan.edges.len() {
        let edge = run.plan.edges[index];
        let Some(times) = edge.times else { continue };
        if taken(run, &edge) != Some(true) {
            continue;
        }
        let used = run.loops.get(index).copied().unwrap_or_default();
        if used >= times {
            let times = if used == 1 { "time" } else { "times" };
            let why = format!("it went back {used} {times} and still did not pass");
            finish(run, RunState::Failed, &why, now);
            return Turn::Over;
        }
        let region = run.plan.reach(edge.to);
        if run.steps.iter().any(|step| region.contains(&step.block) && step.state.active()) {
            continue;
        }
        if let Some(count) = run.loops.get_mut(index) {
            *count += 1;
        }
        let feedback = run.step(edge.from).map(feedback_of).unwrap_or_default();
        reset(run, &region);
        if let Some(step) = run.step_mut(edge.to) {
            step.feedback = feedback;
        }
        run.tell(now, What::WentBack, Some(edge.from), "");
        if let Some(last) = run.log.last_mut() {
            last.to = Some(edge.to);
        }
        turn = Turn::Moved;
    }
    turn
}

fn feedback_of(step: &Step) -> String {
    let parts: Vec<&str> =
        [step.note.as_str(), step.said.as_str()].into_iter().filter(|part| !part.is_empty()).collect();
    parts.join("\n\n")
}

fn reset(run: &mut Run, region: &HashSet<u32>) {
    for step in run.steps.iter_mut().filter(|step| region.contains(&step.block)) {
        let agent = step.agent;
        *step = Step {
            block: step.block,
            tries: step.tries,
            agent,
            earlier_cost: step.earlier_cost + step.cost,
            agents: std::mem::take(&mut step.agents),
            unpriced: step.unpriced,
            ..Step::default()
        };
    }
}

fn unhandled(run: &Run) -> Option<(u32, String)> {
    run.steps.iter().filter(|step| step.state == StepState::Failed).find_map(|step| {
        if is_condition(run, step.block) {
            return None;
        }
        let handled =
            run.plan.edges.iter().filter(|edge| edge.from == step.block).any(|edge| taken(run, edge) == Some(true));
        (!handled).then(|| (step.block, step.note.clone()))
    })
}

fn weigh(run: &Run, block: u32, check: Check) -> bool {
    let sources = || {
        run.plan
            .forward()
            .filter(|edge| edge.to == block && taken(run, edge) == Some(true))
            .filter_map(|edge| run.step(edge.from))
    };
    match check {
        Check::Passed => sources().all(|step| step.state == StepState::Passed),
        Check::Failed => sources().any(|step| step.state == StepState::Failed),
        Check::Spent { over } => run.spent > over,
    }
}

pub fn advance(run: &mut Run, now: u64) -> Vec<u32> {
    if !run.active() {
        return Vec::new();
    }
    let left = run
        .steps
        .iter()
        .any(|step| !step.state.settled() || (step.state == StepState::Failed && !is_condition(run, step.block)));
    if left && run.spent >= run.plan.spend_limit {
        finish(run, RunState::Failed, "it reached its spending limit", now);
        return Vec::new();
    }
    let rounds = run.steps.len() * 4 + 4;
    let mut ready = Vec::new();
    for _ in 0..rounds {
        match go_back(run, now) {
            Turn::Over => return Vec::new(),
            Turn::Moved => continue,
            Turn::Quiet => {}
        }
        if let Some((block, note)) = unhandled(run) {
            let denied = run.plan.block(block).is_some_and(|block| matches!(block.work, Work::You { .. }));
            finish(run, if denied { RunState::Stopped } else { RunState::Failed }, &note, now);
            return Vec::new();
        }
        ready.clear();
        let mut moved = false;
        for index in 0..run.plan.blocks.len() {
            let (id, work) = {
                let block = &run.plan.blocks[index];
                let instant = match &block.work {
                    Work::Condition { check } => Some(*check),
                    _ => None,
                };
                (block.id, instant)
            };
            if run.step(id).is_none_or(|step| step.state != StepState::Pending) {
                continue;
            }
            let ways: Vec<Option<bool>> =
                run.plan.forward().filter(|edge| edge.to == id).map(|edge| taken(run, edge)).collect();
            if ways.iter().any(Option::is_none) || held(run, id) {
                continue;
            }
            if !ways.is_empty() && !ways.contains(&Some(true)) {
                if let Some(step) = run.step_mut(id) {
                    step.state = StepState::Skipped;
                }
                moved = true;
            } else if let Some(check) = work {
                let passed = weigh(run, id, check);
                if let Some(step) = run.step_mut(id) {
                    step.state = if passed { StepState::Passed } else { StepState::Failed };
                    step.tries += 1;
                    step.at = Some(now);
                    step.ended = Some(now);
                }
                moved = true;
            } else {
                ready.push(id);
            }
        }
        if !moved {
            break;
        }
    }
    if ready.is_empty() && run.steps.iter().all(|step| step.state.settled()) {
        finish(run, RunState::Done, "", now);
    }
    ready
}

fn held(run: &Run, block: u32) -> bool {
    run.plan
        .edges
        .iter()
        .any(|edge| edge.times.is_some() && taken(run, edge) == Some(true) && run.plan.reach(edge.to).contains(&block))
}

pub fn starting(run: &mut Run, block: u32, now: u64) -> bool {
    let Some(step) = run.step_mut(block).filter(|step| step.state == StepState::Pending) else { return false };
    step.state = StepState::Starting;
    step.tries += 1;
    step.at = Some(now);
    step.ended = None;
    run.tell(now, What::Began, Some(block), "");
    true
}

pub fn price(run: &mut Run) {
    run.spent = run.steps.iter().map(Step::spent).sum();
}

fn quoted(text: &str) -> String {
    text.lines().map(|line| format!("> {line}")).collect::<Vec<_>>().join("\n")
}

pub fn brief(run: &Run, block: u32, follow_up: bool) -> String {
    let Some(found) = run.plan.block(block) else { return String::new() };
    let (task, judges) = match &found.work {
        Work::Agent { task, judges, .. } | Work::Bot { task, judges, .. } => (task.trim(), *judges),
        _ => return String::new(),
    };
    let feedback = run.step(block).map(|step| step.feedback.as_str()).unwrap_or_default();
    let mut parts = Vec::new();
    if !follow_up && !task.is_empty() {
        parts.push(task.to_string());
    }
    if !follow_up && !run.input.is_empty() {
        parts.push(format!("What this is about:\n{}", quoted(&run.input)));
    }
    if !feedback.is_empty() {
        parts.push(format!("The work came back to you. Fix what went wrong:\n{}", quoted(feedback)));
    }
    for step in before(run, block).into_iter().filter(|step| !step.said.is_empty() || !step.note.is_empty()) {
        let result = if step.state == StepState::Failed { "failed" } else { "passed" };
        parts.push(format!("The step before this one {result}. What it said:\n{}", quoted(&feedback_of(step))));
    }
    if follow_up && parts.is_empty() {
        parts.push("Do your step again.".to_string());
    }
    if judges {
        parts.push(asks_for_verdict());
    }
    parts.join("\n\n")
}

pub fn before(run: &Run, block: u32) -> Vec<&Step> {
    run.plan
        .forward()
        .filter(|edge| edge.to == block && taken(run, edge) == Some(true))
        .filter_map(|edge| run.step(edge.from))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flows::tests::{agent, back, block, edge, plan, test};
    use crate::flows::{Block, Draft};

    fn run(blocks: Vec<Block>, edges: Vec<Edge>) -> Run {
        let draft = Draft { name: "f".into(), plan: plan(blocks, edges), ..Draft::default() };
        draft.check().unwrap();
        begun(1, &Flow { id: 1, draft, next_due: None, created_at: 0, updated_at: 0 }, "", false, 0)
    }

    fn go(run: &mut Run) -> Vec<u32> {
        let ready = advance(run, 1);
        for id in &ready {
            assert!(starting(run, *id, 1));
            assert!(!starting(run, *id, 1), "a step never starts twice");
        }
        assert!(advance(run, 1).is_empty(), "what already started is not offered again");
        ready
    }

    fn end(run: &mut Run, block: u32, passed: bool) {
        conclude(run, block, passed, if passed { "" } else { "exit 1" }, "said", 2);
    }

    fn you(id: u32) -> Block {
        block(id, Work::You { question: String::new() })
    }

    #[test]
    fn steps_side_by_side_start_together_and_the_next_waits_for_both() {
        let mut run =
            run(vec![agent(1), agent(2), agent(3), you(4)], vec![edge(1, 2), edge(1, 3), edge(2, 4), edge(3, 4)]);
        assert_eq!(go(&mut run), [1]);
        end(&mut run, 1, true);
        assert_eq!(go(&mut run), [2, 3]);
        end(&mut run, 3, true);
        assert!(go(&mut run).is_empty());
        end(&mut run, 2, true);
        assert_eq!(go(&mut run), [4]);
        run.step_mut(4).unwrap().state = StepState::Waiting;
        assert!(answer(&mut run, 4, true, "", 3));
        assert!(!answer(&mut run, 4, true, "", 3), "one answer counts once");
        assert!(go(&mut run).is_empty());
        assert_eq!(run.state, RunState::Done);
    }

    #[test]
    fn a_failed_test_goes_back_with_what_failed_until_its_limit() {
        let mut run = run(vec![agent(1), test(2), agent(3)], vec![edge(1, 2), edge(2, 3), back(2, 1, 2)]);
        for round in 1..=3 {
            assert_eq!(go(&mut run), [1]);
            assert_eq!(run.step(1).unwrap().tries, round);
            run.step_mut(1).unwrap().cost = 10;
            end(&mut run, 1, true);
            assert_eq!(go(&mut run), [2]);
            end(&mut run, 2, false);
            if round < 3 {
                advance(&mut run, 2);
                assert_eq!(run.step(1).unwrap().feedback, "exit 1\n\nsaid");
                assert_eq!(run.step(2).unwrap().state, StepState::Pending);
            }
        }
        assert!(go(&mut run).is_empty());
        assert_eq!(run.state, RunState::Failed);
        assert_eq!(run.why, "it went back 2 times and still did not pass");
        assert_eq!(run.step(3).unwrap().state, StepState::Pending, "nothing after the failure ran");
        price(&mut run);
        assert_eq!(run.spent, 30, "every try counts");
    }

    #[test]
    fn a_failure_nobody_expected_ends_the_run() {
        let mut run = run(vec![test(1), agent(2)], vec![edge(1, 2)]);
        go(&mut run);
        end(&mut run, 1, false);
        assert!(go(&mut run).is_empty());
        assert_eq!((run.state, run.why.as_str()), (RunState::Failed, "exit 1"));
    }

    #[test]
    fn a_condition_sends_each_result_its_own_way_and_the_other_way_is_skipped() {
        let check = |check| block(2, Work::Condition { check });
        let ways = || vec![edge(1, 2), edge(2, 3), Edge { on: On::Failed, ..edge(2, 4) }];
        let mut failed = run(vec![test(1), check(Check::Passed), agent(3), agent(4)], ways());
        go(&mut failed);
        end(&mut failed, 1, false);
        assert_eq!(go(&mut failed), [4], "a condition also hears about a failure");
        assert_eq!(failed.step(3).unwrap().state, StepState::Skipped);
        end(&mut failed, 4, true);
        assert!(go(&mut failed).is_empty());
        assert_eq!(failed.state, RunState::Done);
        let mut spent = run(vec![agent(1), check(Check::Spent { over: 100 }), agent(3), agent(4)], ways());
        go(&mut spent);
        spent.spent = 101;
        end(&mut spent, 1, true);
        assert_eq!(go(&mut spent), [3]);
    }

    #[test]
    fn going_back_waits_for_a_step_still_running_beside_it() {
        let mut run = run(
            vec![agent(1), test(2), agent(3), you(4)],
            vec![edge(1, 2), edge(1, 3), edge(2, 4), edge(3, 4), back(2, 1, 1)],
        );
        go(&mut run);
        end(&mut run, 1, true);
        assert_eq!(go(&mut run), [2, 3]);
        end(&mut run, 2, false);
        assert!(go(&mut run).is_empty());
        assert_eq!(run.step(3).unwrap().state, StepState::Starting);
        assert_eq!(run.step(4).unwrap().state, StepState::Pending);
        end(&mut run, 3, true);
        assert_eq!(go(&mut run), [1]);
    }

    #[test]
    fn the_spending_limit_ends_the_run_and_a_no_stops_it() {
        let mut costly = run(vec![agent(1), agent(2)], vec![edge(1, 2)]);
        go(&mut costly);
        costly.spent = costly.plan.spend_limit;
        assert!(advance(&mut costly, 5).is_empty());
        assert_eq!(costly.state, RunState::Failed);
        assert!(costly.steps.iter().all(|step| !step.state.active()));
        let mut last = run(vec![agent(1)], vec![]);
        go(&mut last);
        end(&mut last, 1, true);
        last.spent = last.plan.spend_limit;
        assert!(advance(&mut last, 5).is_empty());
        assert_eq!(last.state, RunState::Done, "nothing was left to stop");
        let mut denied = run(vec![you(1), agent(2)], vec![edge(1, 2)]);
        go(&mut denied);
        denied.step_mut(1).unwrap().state = StepState::Waiting;
        assert!(answer(&mut denied, 1, false, "", 3));
        assert!(go(&mut denied).is_empty());
        assert_eq!((denied.state, denied.why.as_str()), (RunState::Stopped, DENIED));
    }

    #[test]
    fn an_interrupted_step_runs_again_only_when_you_say_so() {
        let mut run = run(vec![test(1)], vec![]);
        go(&mut run);
        interrupt(&mut run, 1, "Octo closed", 2);
        assert!(go(&mut run).is_empty());
        assert!(run.asking().is_some());
        assert!(answer(&mut run, 1, true, "", 3));
        assert_eq!(go(&mut run), [1]);
        assert_eq!(run.step(1).unwrap().tries, 2);
        interrupt(&mut run, 1, "Octo closed", 4);
        assert!(answer(&mut run, 1, false, "", 5));
        assert_eq!(run.state, RunState::Stopped);
    }

    #[test]
    fn the_verdict_is_the_last_line_that_gives_one() {
        assert_eq!(verdict("RESULT: FAIL\nfixed\n**RESULT: PASS**"), Some(true));
        assert_eq!(verdict("looks bad\n`RESULT: FAIL`\n"), Some(false));
        assert_eq!(verdict("the RESULT: PASS line is missing"), None);
        assert_eq!(verdict("RESULT: PASS or RESULT: FAIL"), None);
    }
}
