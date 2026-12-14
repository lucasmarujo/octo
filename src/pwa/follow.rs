use std::io;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::fsutil;
use crate::model::AgentId;
use crate::orchestrator::relay;
use crate::paths::Home;

pub const FILE: &str = "pwa-follow.json";
const LOCK_FILE: &str = "pwa-follow.lock";
const LOCK_WAIT: Duration = Duration::from_secs(1);
pub const SPAN_MS: u64 = 8 * 60 * 60 * 1000;
pub const MAX_FOLLOWS: usize = 32;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Follow {
    pub agent: AgentId,
    pub until: u64,
}

pub fn path(home: &Home) -> PathBuf {
    home.root().join(FILE)
}

pub type Stamp = Option<(SystemTime, u64)>;

pub fn stamp(home: &Home) -> Stamp {
    let meta = std::fs::metadata(path(home)).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}

pub fn load(home: &Home) -> Vec<Follow> {
    fsutil::read_json_opt::<Vec<Follow>>(&path(home)).ok().flatten().unwrap_or_default()
}

pub fn active(list: &[Follow], now: u64) -> Vec<Follow> {
    list.iter().filter(|follow| follow.until > now).copied().collect()
}

pub fn follows(list: &[Follow], agent: AgentId, now: u64) -> bool {
    list.iter().any(|follow| follow.agent == agent && follow.until > now)
}

pub fn followed(list: &[Follow], agent: AgentId, now: u64) -> Vec<Follow> {
    let mut next: Vec<Follow> = active(list, now).into_iter().filter(|follow| follow.agent != agent).collect();
    next.push(Follow { agent, until: now + SPAN_MS });
    let excess = next.len().saturating_sub(MAX_FOLLOWS);
    next.drain(..excess);
    next
}

pub fn unfollowed(list: &[Follow], agents: &[AgentId], now: u64) -> Vec<Follow> {
    active(list, now).into_iter().filter(|follow| !agents.contains(&follow.agent)).collect()
}

fn keep(home: &Home, list: &[Follow]) -> io::Result<()> {
    if list.is_empty() {
        return fsutil::remove_file_if_exists(&path(home));
    }
    fsutil::write_json_atomic(&path(home), &list)
}

pub fn edit(home: &Home, change: impl FnOnce(&[Follow]) -> Vec<Follow>) -> Result<Vec<Follow>, String> {
    let _shared = relay::lock_for(&home.root().join(LOCK_FILE), LOCK_WAIT).map_err(|err| err.to_string())?;
    let next = change(&load(home));
    keep(home, &next).map_err(|err| format!("could not keep the follow: {err}"))?;
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::util::now_ms;

    fn home() -> Home {
        let dir = std::env::temp_dir().join(format!(
            "orkai-pwa-follow-{}-{}-{}",
            std::process::id(),
            now_ms(),
            crate::util::to_hex(&crate::util::random_bytes::<4>().unwrap())
        ));
        let home = Home::at(&dir);
        home.ensure().unwrap();
        home
    }

    #[test]
    fn following_lasts_eight_hours_and_following_again_restarts_the_span() {
        let first = followed(&[], 4, 1_000);
        assert_eq!(first, [Follow { agent: 4, until: 1_000 + SPAN_MS }]);
        assert!(follows(&first, 4, 1_000 + SPAN_MS - 1));
        assert!(!follows(&first, 4, 1_000 + SPAN_MS), "an activity never outlives eight hours");
        let again = followed(&first, 4, 5_000);
        assert_eq!(again, [Follow { agent: 4, until: 5_000 + SPAN_MS }], "one activity per session");
    }

    #[test]
    fn unfollowing_drops_the_agents_and_every_expired_follow() {
        let list = [Follow { agent: 1, until: 50 }, Follow { agent: 2, until: 500 }, Follow { agent: 3, until: 500 }];
        assert_eq!(unfollowed(&list, &[2], 100), [Follow { agent: 3, until: 500 }]);
        assert_eq!(active(&list, 100), [list[1], list[2]]);
        assert!(unfollowed(&list, &[], 600).is_empty());
    }

    #[test]
    fn the_list_stays_bounded_dropping_the_oldest() {
        let mut list = Vec::new();
        for agent in 0..MAX_FOLLOWS as AgentId + 3 {
            list = followed(&list, agent, 10);
        }
        assert_eq!(list.len(), MAX_FOLLOWS);
        assert_eq!(list.first().unwrap().agent, 3);
    }

    #[test]
    fn follows_survive_a_restart_and_an_empty_list_removes_the_file() {
        let home = home();
        assert!(load(&home).is_empty());
        assert!(stamp(&home).is_none());
        let list = edit(&home, |list| followed(list, 7, now_ms())).unwrap();
        assert_eq!(load(&home), list);
        assert!(stamp(&home).is_some());
        edit(&home, |list| unfollowed(list, &[7], now_ms())).unwrap();
        assert!(!path(&home).exists());
        std::fs::write(path(&home), "not json").unwrap();
        assert!(load(&home).is_empty(), "a damaged file follows nothing");
    }
}
