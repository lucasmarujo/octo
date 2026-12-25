use std::collections::HashSet;
use std::io;
use std::path::PathBuf;
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::fsutil;
use crate::model::{AgentId, AgentKind, AgentState};
use crate::mute::{self, Channel, Kind};
use crate::notify::{Alert, Cause};
use crate::paths::Home;
use crate::pwa::bridge;
use crate::pwa::follow;
use crate::pwa::protocol::{PhoneAlerts, Push, UsageEntry};
use crate::pwa::relay;
use crate::util::now_ms;

pub const FILE: &str = "pwa-push.json";
const WARNED_FILE: &str = "pwa-plans.json";
const SAME_WINDOW_MS: u64 = 30 * 60 * 1000;
pub const EXPO_PUSH_URL: &str = "https://exp.host/--/api/v2/push/send";
pub const MAX_PHONES: usize = 16;
pub const BATCH: usize = 100;
const TIMEOUT: Duration = Duration::from_secs(15);
const MAX_ANSWER_BYTES: u64 = 256 * 1024;
const MAX_ID: usize = 64;
const MAX_TOKEN: usize = 128;
const TOKEN_PREFIXES: [&str; 2] = ["ExponentPushToken[", "ExpoPushToken["];
const TOKEN_END: char = ']';
const TITLE: &str = "Octo";
const CHANNEL: &str = "agents";
const QUIET_CHANNEL: &str = "quiet";
const PASSIVE: &str = "passive";
const REQUEST_CATEGORY: &str = "request";
const SOUND: &str = "default";
const PRIORITY: &str = "high";
const FAILED: &str = "error";
const UNREGISTERED: &str = "DeviceNotRegistered";
pub const MOVED_BODY: &str = "Octo is back online at a new address. Open the app to reconnect.";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Phone {
    pub client: String,
    pub token: String,
    pub device: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub address: Option<String>,
    #[serde(default)]
    pub alerts: PhoneAlerts,
}

impl Phone {
    fn wants(&self, kind: Kind) -> bool {
        match kind {
            Kind::Requests => self.alerts.requests,
            Kind::Finished => self.alerts.finished,
            Kind::Failures => true,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum About {
    Bot(u64),
    Plan(AgentKind),
    Flow(u64),
}

impl About {
    fn wanted_by(self, phone: &Phone) -> bool {
        match self {
            About::Bot(_) => phone.alerts.bots,
            About::Plan(_) => phone.alerts.plans,
            About::Flow(_) => phone.alerts.requests,
        }
    }

    fn payload(self, device: &str) -> Payload {
        let device = device.to_string();
        match self {
            About::Bot(bot) => Payload::Bot(BotTarget { device, bot }),
            About::Plan(plan) => Payload::Plan(PlanTarget { device, plan }),
            About::Flow(flow) => Payload::Flow(FlowTarget { device, flow }),
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct BotTarget {
    pub device: String,
    pub bot: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct FlowTarget {
    pub device: String,
    pub flow: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PlanTarget {
    pub device: String,
    pub plan: AgentKind,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Waiting,
    Done,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Target {
    pub device: String,
    pub agent: AgentId,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<Phase>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Moved {
    pub device: String,
    pub moved: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(untagged)]
pub enum Payload {
    Agent(Target),
    Moved(Moved),
    Bot(BotTarget),
    Plan(PlanTarget),
    Flow(FlowTarget),
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub to: String,
    pub title: &'static str,
    pub body: String,
    pub data: Payload,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sound: Option<&'static str>,
    pub priority: &'static str,
    pub channel_id: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interruption_level: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category_id: Option<&'static str>,
    #[serde(rename = "_contentAvailable", skip_serializing_if = "std::ops::Not::not")]
    pub content_available: bool,
}

#[derive(Deserialize, Default)]
struct Answer {
    #[serde(default)]
    data: Vec<Ticket>,
    #[serde(default)]
    errors: Vec<ApiError>,
}

#[derive(Deserialize)]
struct ApiError {
    #[serde(default)]
    code: String,
}

#[derive(Deserialize, Default)]
struct Ticket {
    #[serde(default)]
    status: String,
    #[serde(default)]
    details: Option<Details>,
}

#[derive(Deserialize, Default)]
struct Details {
    #[serde(default)]
    error: Option<String>,
}

impl Ticket {
    fn error_code(&self) -> Option<&str> {
        (self.status == FAILED)
            .then(|| self.details.as_ref().and_then(|details| details.error.as_deref()).unwrap_or("unknown"))
    }
}

pub fn path(home: &Home) -> PathBuf {
    home.root().join(FILE)
}

pub fn phones(home: &Home) -> Vec<Phone> {
    fsutil::read_json_opt::<Vec<Phone>>(&path(home)).ok().flatten().unwrap_or_default()
}

fn keep(home: &Home, list: &[Phone]) -> io::Result<()> {
    if list.is_empty() {
        return fsutil::remove_file_if_exists(&path(home));
    }
    fsutil::write_json_atomic(&path(home), &list)
}

fn plain_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= MAX_ID && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn valid_token(token: &str) -> bool {
    token.len() <= MAX_TOKEN
        && TOKEN_PREFIXES.iter().any(|prefix| {
            token.strip_prefix(prefix).and_then(|rest| rest.strip_suffix(TOKEN_END)).is_some_and(plain_id)
        })
}

pub fn registered(list: &[Phone], client: &str, push: Option<&Push>, address: Option<&str>) -> Vec<Phone> {
    let target = push.filter(|push| valid_token(&push.token) && plain_id(&push.device));
    let mut next: Vec<Phone> = list
        .iter()
        .filter(|phone| phone.client != client && target.is_none_or(|push| phone.token != push.token))
        .cloned()
        .collect();
    if let Some(push) = target {
        next.push(Phone {
            client: client.to_string(),
            token: push.token.clone(),
            device: push.device.clone(),
            address: address.map(str::to_string),
            alerts: push.alerts.unwrap_or_default(),
        });
    }
    let excess = next.len().saturating_sub(MAX_PHONES);
    next.drain(..excess);
    next
}

pub fn register(home: &Home, client: Option<&str>, push: Option<&Push>) {
    let Some(client) = client.filter(|client| plain_id(client)) else { return };
    let current = phones(home);
    let next = registered(&current, client, push, relay::address(home).as_deref());
    if next == current {
        return;
    }
    if let Err(error) = keep(home, &next) {
        bridge::diag(home, &format!("could not keep the notifications of a phone: {error}"));
    }
}

pub fn phase(alert: &Alert) -> Option<Phase> {
    match (alert.cause, alert.state) {
        (Cause::Agent, AgentState::Paused) => Some(Phase::Waiting),
        (Cause::Agent, _) => Some(Phase::Done),
        _ => None,
    }
}

pub fn messages(phones: &[Phone], alerts: &[Alert], followed: &[AgentId], quiet: &[Kind]) -> Vec<Message> {
    phones
        .iter()
        .flat_map(|phone| {
            alerts.iter().filter(|alert| phone.wants(Kind::of(alert))).map(move |alert| {
                let state = phase(alert).filter(|_| followed.contains(&alert.id));
                let kind = Kind::of(alert);
                let hushed = quiet.contains(&kind);
                Message {
                    to: phone.token.clone(),
                    title: TITLE,
                    body: alert.message(),
                    data: Payload::Agent(Target { device: phone.device.clone(), agent: alert.id, state }),
                    sound: (!hushed).then_some(SOUND),
                    priority: PRIORITY,
                    channel_id: if hushed { QUIET_CHANNEL } else { CHANNEL },
                    interruption_level: hushed.then_some(PASSIVE),
                    category_id: (kind == Kind::Requests).then_some(REQUEST_CATEGORY),
                    content_available: state.is_some(),
                }
            })
        })
        .collect()
}

pub fn told(phones: &[Phone], about: About, body: &str) -> Vec<Message> {
    phones
        .iter()
        .filter(|phone| about.wanted_by(phone))
        .map(|phone| Message {
            to: phone.token.clone(),
            title: TITLE,
            body: body.to_string(),
            data: about.payload(&phone.device),
            sound: Some(SOUND),
            priority: PRIORITY,
            channel_id: CHANNEL,
            interruption_level: None,
            category_id: None,
            content_available: false,
        })
        .collect()
}

pub fn tell(home: &Home, about: About, body: &str) {
    let outgoing = told(&phones(home), about, body);
    if outgoing.is_empty() {
        return;
    }
    let home = home.clone();
    let _ = thread::Builder::new().name("orkai-push".into()).spawn(move || send(&home, EXPO_PUSH_URL, &outgoing));
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Warned {
    pub kind: AgentKind,
    pub window: String,
    pub resets_at: Option<u64>,
}

pub fn plans_to_warn(
    entries: &[UsageEntry],
    warned: &[Warned],
    percent: u8,
) -> (Vec<(AgentKind, String)>, Vec<Warned>) {
    let mut told = Vec::new();
    let mut next = Vec::new();
    for entry in entries {
        if entry.windows.is_empty() {
            next.extend(warned.iter().filter(|known| known.kind == entry.kind).cloned());
        }
        for window in &entry.windows {
            if window.used < f64::from(percent) {
                continue;
            }
            let known = warned.iter().find(|known| known.kind == entry.kind && known.window == window.label);
            let same = known.is_some_and(|known| match (known.resets_at, window.resets_at) {
                (Some(before), Some(after)) => after < before.saturating_add(SAME_WINDOW_MS),
                _ => true,
            });
            if !same {
                told.push((
                    entry.kind,
                    format!("{} used {:.0}% of its {} limit", entry.kind.label(), window.used, window.label),
                ));
            }
            let resets_at =
                if same { known.and_then(|known| known.resets_at).or(window.resets_at) } else { window.resets_at };
            next.push(Warned { kind: entry.kind, window: window.label.clone(), resets_at });
        }
    }
    (told, next)
}

pub fn warn_about_plans(home: &Home, entries: &[UsageEntry], percent: u8) {
    if phones(home).is_empty() {
        return;
    }
    let file = home.root().join(WARNED_FILE);
    let warned = fsutil::read_json_opt::<Vec<Warned>>(&file).ok().flatten().unwrap_or_default();
    let (due, next) = plans_to_warn(entries, &warned, percent);
    if next != warned && fsutil::write_json_atomic(&file, &next).is_err() {
        return;
    }
    let muted = mute::load(home).channel_muted(Channel::Phone, now_ms());
    for (kind, body) in due.into_iter().filter(|_| !muted) {
        tell(home, About::Plan(kind), &body);
    }
}

pub fn finished(alerts: &[Alert], followed: &[AgentId]) -> Vec<AgentId> {
    alerts
        .iter()
        .filter(|alert| phase(alert) == Some(Phase::Done) && followed.contains(&alert.id))
        .map(|alert| alert.id)
        .collect()
}

pub fn moved(phones: &[Phone], address: &str) -> Vec<Message> {
    phones
        .iter()
        .filter(|phone| phone.address.as_deref() != Some(address))
        .map(|phone| Message {
            to: phone.token.clone(),
            title: TITLE,
            body: MOVED_BODY.to_string(),
            data: Payload::Moved(Moved { device: phone.device.clone(), moved: address.to_string() }),
            sound: Some(SOUND),
            priority: PRIORITY,
            channel_id: CHANNEL,
            interruption_level: None,
            category_id: None,
            content_available: false,
        })
        .collect()
}

fn unregistered(batch: &[Message], tickets: &[Ticket]) -> Vec<String> {
    batch
        .iter()
        .zip(tickets)
        .filter(|(_, ticket)| ticket.error_code() == Some(UNREGISTERED))
        .map(|(message, _)| message.to.clone())
        .collect()
}

fn post(url: &str, batch: &[Message]) -> io::Result<Answer> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(TIMEOUT))
        .http_status_as_error(false)
        .https_only(url.starts_with("https://"))
        .user_agent(format!("orkai/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let body = serde_json::to_vec(batch).map_err(io::Error::other)?;
    let mut response = agent
        .post(url)
        .header("Accept", "application/json")
        .header("Content-Type", "application/json")
        .send(body)
        .map_err(|e| io::Error::other(format!("{url}: {e}")))?;
    let status = response.status();
    let body = response
        .body_mut()
        .with_config()
        .limit(MAX_ANSWER_BYTES)
        .read_to_vec()
        .map_err(|e| io::Error::other(format!("{url}: {e}")))?;
    let answer = serde_json::from_slice::<Answer>(&body);
    if !status.is_success() {
        let code = answer
            .ok()
            .and_then(|answer| answer.errors.into_iter().next())
            .map(|error| error.code)
            .filter(|code| plain_id(code));
        let code = code.as_deref().unwrap_or("unknown");
        return Err(io::Error::other(format!("Expo HTTP {} ({code})", status.as_u16())));
    }
    answer.map_err(|_| io::Error::other("invalid Expo push response"))
}

fn send(home: &Home, url: &str, outgoing: &[Message]) {
    let mut gone = HashSet::new();
    for batch in outgoing.chunks(BATCH) {
        match post(url, batch) {
            Ok(answer) => {
                let codes: HashSet<_> = answer.data.iter().filter_map(Ticket::error_code).collect();
                for code in codes {
                    let code = if plain_id(code) { code } else { "unknown" };
                    bridge::diag(home, &format!("Expo rejected a phone notification: {code}"));
                }
                if answer.data.len() == batch.len() {
                    gone.extend(unregistered(batch, &answer.data));
                } else {
                    bridge::diag(home, "Expo returned an unexpected number of push tickets");
                }
            }
            Err(error) => bridge::diag(home, &format!("could not notify the phones: {error}")),
        }
    }
    if gone.is_empty() {
        return;
    }
    let left: Vec<Phone> = phones(home).into_iter().filter(|phone| !gone.contains(&phone.token)).collect();
    if let Err(error) = keep(home, &left) {
        bridge::diag(home, &format!("could not forget the phones that left: {error}"));
    }
}

pub fn deliver_to(home: &Home, url: &str, alerts: &[Alert], followed: &[AgentId], quiet: &[Kind]) {
    send(home, url, &messages(&phones(home), alerts, followed, quiet));
}

pub fn announce_move_to(home: &Home, url: &str, address: &str) {
    send(home, url, &moved(&phones(home), address));
}

pub fn announce_move(home: &Home, address: &str) {
    if phones(home).is_empty() {
        return;
    }
    let (home, address) = (home.clone(), address.to_string());
    let _ = thread::Builder::new()
        .name("orkai-push-moved".into())
        .spawn(move || announce_move_to(&home, EXPO_PUSH_URL, &address));
}

fn followed(home: &Home, remote: bool) -> Vec<AgentId> {
    if remote {
        return Vec::new();
    }
    follow::active(&follow::load(home), now_ms()).iter().map(|follow| follow.agent).collect()
}

fn end_follows(home: &Home, ended: &[AgentId]) {
    if ended.is_empty() {
        return;
    }
    if let Err(error) = follow::edit(home, |list| follow::unfollowed(list, ended, now_ms())) {
        bridge::diag(home, &format!("could not stop following a finished agent: {error}"));
    }
}

pub fn notify(home: &Home, alerts: &[Alert], remote: bool) {
    let followed = followed(home, remote);
    end_follows(home, &finished(alerts, &followed));
    let mutes = mute::load(home);
    let alerts = mutes.deliver(home, alerts, Channel::Phone, remote, now_ms());
    if alerts.is_empty() || phones(home).is_empty() {
        return;
    }
    let (home, quiet) = (home.clone(), mutes.quiet().to_vec());
    let _ = thread::Builder::new()
        .name("orkai-push".into())
        .spawn(move || deliver_to(&home, EXPO_PUSH_URL, &alerts, &followed, &quiet));
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc;

    use super::*;
    use crate::notify::{Cause, Facts};
    use crate::pwa::protocol::UsageWindow;
    use crate::util::now_ms;

    const TOKEN: &str = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]";
    const OTHER: &str = "ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]";

    fn home() -> Home {
        let dir = std::env::temp_dir().join(format!(
            "orkai-pwa-push-{}-{}-{}",
            std::process::id(),
            now_ms(),
            crate::util::to_hex(&crate::util::random_bytes::<4>().unwrap())
        ));
        let home = Home::at(&dir);
        home.ensure().unwrap();
        home
    }

    fn push(token: &str, device: &str) -> Push {
        Push { token: token.into(), device: device.into(), alerts: None }
    }

    fn phone(client: &str, token: &str, device: &str) -> Phone {
        Phone {
            client: client.into(),
            token: token.into(),
            device: device.into(),
            address: None,
            alerts: PhoneAlerts::default(),
        }
    }

    fn alert(id: AgentId, name: &str, state: AgentState) -> Alert {
        Alert {
            id,
            name: name.into(),
            kind: AgentKind::Claude,
            state,
            cause: Cause::Agent,
            session: "default".into(),
            project: "dev/work".into(),
            cwd: "/work".into(),
            activity: String::new(),
            facts: Facts::default(),
        }
    }

    #[test]
    fn each_phone_only_gets_the_kinds_of_alert_it_left_on() {
        let quiet = PhoneAlerts { requests: true, finished: false, bots: false, plans: true };
        let list = registered(&[], "c1", Some(&Push { alerts: Some(quiet), ..push(TOKEN, "d1") }), None);
        let both = [alert(1, "a", AgentState::Paused), alert(2, "b", AgentState::Done)];
        let bodies: Vec<String> = messages(&list, &both, &[], &[]).into_iter().map(|message| message.body).collect();
        assert_eq!(bodies, ["a is waiting for you"]);
        assert!(told(&list, About::Bot(4), "x").is_empty());
        let plan = told(&list, About::Plan(AgentKind::Claude), "x");
        assert_eq!(serde_json::to_value(&plan[0].data).unwrap(), serde_json::json!({"device": "d1", "plan": "claude"}));
        let open = told(&[phone("c2", OTHER, "d2")], About::Bot(4), "x");
        assert_eq!(serde_json::to_value(&open[0].data).unwrap(), serde_json::json!({"device": "d2", "bot": 4}));
        let old: Phone = serde_json::from_str(r#"{"client":"c","token":"t","device":"d"}"#).unwrap();
        assert_eq!(old.alerts, PhoneAlerts::default(), "a phone kept by an older Octo keeps every alert");
    }

    #[test]
    fn a_plan_warns_once_per_window_even_when_its_reset_time_wobbles() {
        let entry = |used: f64, resets: u64| UsageEntry {
            kind: AgentKind::Claude,
            windows: vec![UsageWindow { label: "5h".into(), used, resets_at: Some(resets) }],
            credits: None,
            problem: None,
        };
        let (due, warned) = plans_to_warn(&[entry(79.0, 1_000)], &[], 80);
        assert!(due.is_empty() && warned.is_empty());
        let (due, warned) = plans_to_warn(&[entry(81.0, 1_000)], &warned, 80);
        assert_eq!(due.len(), 1);
        let (due, warned) = plans_to_warn(&[entry(95.0, 1_900)], &warned, 80);
        assert!(due.is_empty(), "the same window is told once");
        let silent = UsageEntry { windows: vec![], ..entry(0.0, 0) };
        let (due, warned) = plans_to_warn(&[silent], &warned, 80);
        assert_eq!((due.len(), warned.len()), (0, 1), "a failed read forgets nothing");
        let (due, _) = plans_to_warn(&[entry(85.0, 1_000 + SAME_WINDOW_MS)], &warned, 80);
        assert_eq!(due.len(), 1, "the next window warns again");
    }

    #[test]
    fn a_phone_that_allows_notifications_is_kept_once_with_its_latest_token() {
        let first = registered(&[], "c1", Some(&push(TOKEN, "d1")), None);
        assert_eq!(first, [phone("c1", TOKEN, "d1")]);
        let renewed = registered(&first, "c1", Some(&push(OTHER, "d1")), None);
        assert_eq!(renewed, [phone("c1", OTHER, "d1")], "a new token replaces the old one of the same app");
        let both = registered(&renewed, "c2", Some(&push(TOKEN, "d9")), None);
        assert_eq!(both, [phone("c1", OTHER, "d1"), phone("c2", TOKEN, "d9")]);
        let reinstalled = registered(&both, "c3", Some(&push(OTHER, "d1")), None);
        assert_eq!(
            reinstalled,
            [phone("c2", TOKEN, "d9"), phone("c3", OTHER, "d1")],
            "one token never gets two pushes"
        );
    }

    #[test]
    fn a_phone_that_turns_notifications_off_or_sends_junk_is_forgotten() {
        let list = [phone("c1", TOKEN, "d1"), phone("c2", OTHER, "d2")];
        assert_eq!(registered(&list, "c1", None, None), [phone("c2", OTHER, "d2")]);
        for junk in [
            push("not-a-token", "d1"),
            push("ExponentPushToken[]", "d1"),
            push("ExponentPushToken[a b]", "d1"),
            push(TOKEN, ""),
        ] {
            assert_eq!(registered(&list, "c1", Some(&junk), None), [phone("c2", OTHER, "d2")], "{junk:?}");
        }
        let long = format!("ExponentPushToken[{}]", "a".repeat(MAX_TOKEN));
        assert_eq!(registered(&list, "c1", Some(&push(&long, "d1")), None), [phone("c2", OTHER, "d2")]);
        assert_eq!(
            registered(&[], "c1", Some(&push("ExpoPushToken[abc-_9]", "d1")), None),
            [phone("c1", "ExpoPushToken[abc-_9]", "d1")]
        );
    }

    #[test]
    fn the_list_of_phones_stays_bounded_dropping_the_oldest() {
        let mut list = Vec::new();
        for index in 0..MAX_PHONES + 3 {
            list = registered(
                &list,
                &format!("c{index}"),
                Some(&push(&format!("ExponentPushToken[t{index}]"), "d")),
                None,
            );
        }
        assert_eq!(list.len(), MAX_PHONES);
        assert_eq!(list.first().unwrap().client, "c3");
        assert_eq!(list.last().unwrap().client, format!("c{}", MAX_PHONES + 2));
    }

    #[test]
    fn the_phones_are_kept_on_disk_for_the_desktop_and_the_file_goes_with_the_last_one() {
        let home = home();
        register(&home, Some("c1"), Some(&push(TOKEN, "d1")));
        assert_eq!(phones(&home), [phone("c1", TOKEN, "d1")]);
        register(&home, None, Some(&push(OTHER, "d2")));
        register(&home, Some("bad id"), Some(&push(OTHER, "d2")));
        assert_eq!(phones(&home), [phone("c1", TOKEN, "d1")], "a phone without a plain id is never kept");
        register(&home, Some("c1"), None);
        assert!(phones(&home).is_empty());
        assert!(!path(&home).exists());
        std::fs::remove_dir_all(home.root()).unwrap();
    }

    #[test]
    fn every_alert_reaches_every_phone_with_the_agent_to_open_and_no_name_of_the_computer() {
        let list = [phone("c1", TOKEN, "d1"), phone("c2", OTHER, "d2")];
        let alerts = [alert(4, "fix-login", AgentState::Paused), alert(7, "docs", AgentState::Done)];
        let sent = messages(&list, &alerts, &[], &[]);
        assert_eq!(sent.len(), 4);
        assert_eq!(
            serde_json::to_value(&sent[0]).unwrap(),
            serde_json::json!({
                "to": TOKEN,
                "title": "Octo",
                "body": "fix-login is waiting for you",
                "data": { "device": "d1", "agent": 4 },
                "sound": "default",
                "priority": "high",
                "channelId": "agents",
                "categoryId": "request"
            })
        );
        assert_eq!(sent[1].body, "docs finished");
        assert_eq!(
            (sent[3].to.as_str(), &sent[3].data),
            (OTHER, &Payload::Agent(Target { device: "d2".into(), agent: 7, state: None }))
        );
    }

    #[test]
    fn a_quiet_kind_arrives_without_sound_on_the_quiet_channel_and_the_others_still_ring() {
        let checks = Alert { cause: Cause::Checks(17), ..alert(4, "fix-login", AgentState::Done) };
        let alerts = [alert(4, "fix-login", AgentState::Paused), alert(7, "docs", AgentState::Done), checks];
        let sent = messages(&[phone("c1", TOKEN, "d1")], &alerts, &[], &[Kind::Finished]);
        assert_eq!(
            serde_json::to_value(&sent[1]).unwrap(),
            serde_json::json!({
                "to": TOKEN,
                "title": "Octo",
                "body": "docs finished",
                "data": { "device": "d1", "agent": 7 },
                "priority": "high",
                "channelId": "quiet",
                "interruptionLevel": "passive"
            })
        );
        assert_eq!((sent[0].sound, sent[0].channel_id), (Some("default"), "agents"), "a request still rings");
        assert_eq!(
            (sent[2].sound, sent[2].category_id),
            (Some("default"), None),
            "only requests offer to open the request"
        );
        let all =
            messages(&[phone("c1", TOKEN, "d1")], &alerts, &[], &[Kind::Requests, Kind::Finished, Kind::Failures]);
        assert!(all.iter().all(|message| message.sound.is_none() && message.channel_id == "quiet"));
        assert_eq!(all[0].category_id, Some("request"), "a quiet request can still be opened from the watch");
    }

    #[test]
    fn a_followed_agent_wakes_the_phone_with_its_state_and_only_its_state() {
        let alerts = [alert(4, "fix-login", AgentState::Paused), alert(7, "docs", AgentState::Done)];
        let sent = messages(&[phone("c1", TOKEN, "d1")], &alerts, &[4, 7], &[]);
        assert_eq!(
            serde_json::to_value(&sent[0]).unwrap(),
            serde_json::json!({
                "to": TOKEN,
                "title": "Octo",
                "body": "fix-login is waiting for you",
                "data": { "device": "d1", "agent": 4, "state": "waiting" },
                "sound": "default",
                "priority": "high",
                "channelId": "agents",
                "categoryId": "request",
                "_contentAvailable": true
            })
        );
        assert_eq!(sent[1].data, Payload::Agent(Target { device: "d1".into(), agent: 7, state: Some(Phase::Done) }));
        let only = messages(&[phone("c1", TOKEN, "d1")], &alerts, &[7], &[]);
        assert!(!only[0].content_available, "an agent nobody follows never wakes the app");
        assert_eq!(finished(&alerts, &[4, 7]), [7], "a question keeps the follow");
        assert!(finished(&alerts, &[4]).is_empty());
    }

    #[test]
    fn a_finished_agent_stops_being_followed_and_a_remote_one_never_touches_the_follows() {
        let home = home();
        follow::edit(&home, |list| follow::followed(&follow::followed(list, 3, now_ms()), 4, now_ms())).unwrap();
        notify(&home, &[alert(3, "fix-login", AgentState::Done)], true);
        assert_eq!(followed(&home, false), [3, 4], "agent 3 of another computer is not ours");
        notify(&home, &[alert(3, "fix-login", AgentState::Done), alert(4, "docs", AgentState::Paused)], false);
        assert_eq!(followed(&home, false), [4]);
        assert!(followed(&home, true).is_empty());
        std::fs::remove_dir_all(home.root()).unwrap();
    }

    #[test]
    fn failing_checks_are_pushed_as_checks_and_a_muted_phone_does_not_get_them() {
        use crate::mute::{Mutes, Target};

        let checks = Alert { cause: Cause::Checks(17), ..alert(4, "fix-login", AgentState::Done) };
        let sent = messages(&[phone("c1", TOKEN, "d1")], std::slice::from_ref(&checks), &[4], &[]);
        assert_eq!(sent[0].body, "fix-login: checks failing on PR #17");
        assert!(!sent[0].content_available, "failing checks do not change a followed activity");
        let mut mutes = Mutes::default();
        mutes.set(Target::Agent(4), None, 1).unwrap();
        assert!(mutes.allowed(&[checks], Channel::Phone, 2).is_empty());
    }

    #[test]
    fn a_muted_alert_is_not_pushed_but_a_question_still_is() {
        use crate::mute::{Mutes, Target};

        let mut mutes = Mutes::default();
        mutes.set(Target::Channel(Channel::Phone), None, 1).unwrap();
        let alerts = [alert(4, "fix-login", AgentState::Paused), alert(7, "docs", AgentState::Done)];
        let pushed = mutes.allowed(&alerts, Channel::Phone, 2);
        let sent = messages(&[phone("c1", TOKEN, "d1")], &pushed, &[], &[]);
        assert_eq!(sent.len(), 1);
        assert_eq!(sent[0].body, "fix-login is waiting for you");
        let code = include_str!("push.rs").split("#[cfg(test)]").next().unwrap();
        assert!(code.contains("mutes.deliver(home, alerts, Channel::Phone, remote, now_ms())"));
    }

    #[test]
    fn a_phone_the_push_service_no_longer_knows_is_named_and_other_errors_are_not() {
        let list = [phone("c1", TOKEN, "d1"), phone("c2", OTHER, "d2"), phone("c3", "ExponentPushToken[zz]", "d3")];
        let batch = messages(&list, &[alert(1, "a", AgentState::Done)], &[], &[]);
        let answer = br#"{"data":[{"status":"ok","id":"1"},{"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}},{"status":"error","details":{"error":"MessageRateExceeded"}}]}"#;
        let answer: Answer = serde_json::from_slice(answer).unwrap();
        assert_eq!(unregistered(&batch, &answer.data), [OTHER]);
    }

    fn push_service_with_status(status: &'static str, answer: &'static str) -> (String, mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/--/api/v2/push/send", listener.local_addr().unwrap());
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                let read = stream.read(&mut chunk).unwrap();
                request.extend_from_slice(&chunk[..read]);
                let text = String::from_utf8_lossy(&request).to_string();
                if let Some(end) = text.find("\r\n\r\n") {
                    let length = text[..end]
                        .lines()
                        .find_map(|line| {
                            line.to_ascii_lowercase()
                                .strip_prefix("content-length:")
                                .map(|v| v.trim().parse::<usize>().unwrap())
                        })
                        .unwrap();
                    if request.len() >= end + 4 + length {
                        break;
                    }
                }
            }
            write!(stream, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{answer}", answer.len()).unwrap();
            tx.send(String::from_utf8(request).unwrap()).unwrap();
        });
        (url, rx)
    }

    fn push_service(answer: &'static str) -> (String, mpsc::Receiver<String>) {
        push_service_with_status("200 OK", answer)
    }

    #[test]
    fn expo_http_errors_preserve_only_the_status_and_error_code() {
        let (url, rx) = push_service_with_status(
            "400 Bad Request",
            r#"{"errors":[{"code":"PUSH_TOO_MANY_EXPERIENCE_IDS","message":"private ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"}]}"#,
        );
        let batch = messages(&[phone("c1", TOKEN, "d1")], &[alert(3, "fix-login", AgentState::Done)], &[], &[]);
        let error = post(&url, &batch).err().unwrap();
        rx.recv_timeout(Duration::from_secs(10)).unwrap();
        assert_eq!(error.to_string(), "Expo HTTP 400 (PUSH_TOO_MANY_EXPERIENCE_IDS)");
    }

    #[test]
    fn the_desktop_posts_the_alerts_to_the_push_service_and_forgets_uninstalled_phones() {
        let home = home();
        register(&home, Some("c1"), Some(&push(TOKEN, "d1")));
        register(&home, Some("c2"), Some(&push(OTHER, "d2")));
        let (url, rx) = push_service(
            r#"{"data":[{"status":"ok","id":"1"},{"status":"error","details":{"error":"DeviceNotRegistered"}}]}"#,
        );
        deliver_to(&home, &url, &[alert(3, "fix-login", AgentState::Done)], &[], &[]);
        let request = rx.recv_timeout(Duration::from_secs(10)).unwrap();
        assert!(request.starts_with("POST /--/api/v2/push/send"));
        let body: serde_json::Value = serde_json::from_str(&request[request.find("\r\n\r\n").unwrap() + 4..]).unwrap();
        assert_eq!(body[0]["to"], TOKEN);
        assert_eq!(body[1]["to"], OTHER);
        assert_eq!(body[0]["body"], "fix-login finished");
        assert_eq!(body[0]["title"], "Octo");
        assert_eq!(body[0]["channelId"], "agents");
        assert_eq!(body[0]["sound"], "default");
        assert_eq!(phones(&home), [phone("c1", TOKEN, "d1")], "the uninstalled phone gets no more pushes");
        std::fs::remove_dir_all(home.root()).unwrap();
    }

    #[test]
    fn push_credential_errors_are_logged_without_tokens_or_messages() {
        let home = home();
        register(&home, Some("c1"), Some(&push(TOKEN, "d1")));
        let (url, rx) = push_service(
            r#"{"data":[{"status":"error","message":"private ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]","details":{"error":"InvalidCredentials"}}]}"#,
        );
        deliver_to(&home, &url, &[alert(3, "fix-login", AgentState::Done)], &[], &[]);
        rx.recv_timeout(Duration::from_secs(10)).unwrap();
        let log = std::fs::read_to_string(home.root().join("pwa.log")).unwrap();
        assert!(log.contains("InvalidCredentials"));
        assert!(!log.contains(TOKEN));
        assert!(!log.contains("private"));
        assert_eq!(phones(&home).len(), 1);
        std::fs::remove_dir_all(home.root()).unwrap();
    }

    #[test]
    fn a_new_address_reaches_every_phone_with_the_computer_it_belongs_to_and_no_name() {
        let list = [phone("c1", TOKEN, "d1"), phone("c2", OTHER, "d2")];
        let sent = moved(&list, "https://new.trycloudflare.com");
        assert_eq!(
            serde_json::to_value(&sent).unwrap(),
            serde_json::json!([
                {
                    "to": TOKEN,
                    "title": "Octo",
                    "body": MOVED_BODY,
                    "data": { "device": "d1", "moved": "https://new.trycloudflare.com" },
                    "sound": "default",
                    "priority": "high",
                    "channelId": "agents"
                },
                {
                    "to": OTHER,
                    "title": "Octo",
                    "body": MOVED_BODY,
                    "data": { "device": "d2", "moved": "https://new.trycloudflare.com" },
                    "sound": "default",
                    "priority": "high",
                    "channelId": "agents"
                }
            ])
        );
        assert!(moved(&[], "https://new.trycloudflare.com").is_empty());
    }

    #[test]
    fn a_phone_that_already_knows_the_fixed_address_is_not_told_again() {
        const FIXED: &str = "https://0123456789abcdef0123456789abcdef.octo.marujo.dev";
        let settled = registered(&[], "c1", Some(&push(TOKEN, "d1")), Some(FIXED));
        assert_eq!(settled[0].address.as_deref(), Some(FIXED), "a phone that connects came through this address");
        let both = registered(&settled, "c2", Some(&push(OTHER, "d2")), None);
        let told = moved(&both, FIXED);
        assert_eq!(told.len(), 1, "only the phone still on an old address hears about the move");
        assert_eq!(told[0].to, OTHER);
        assert_eq!(moved(&both, "https://fedcba9876543210fedcba9876543210.octo.marujo.dev").len(), 2);
        let saved = serde_json::to_string(&both).unwrap();
        assert_eq!(serde_json::from_str::<Vec<Phone>>(&saved).unwrap(), both);
        let before: Vec<Phone> =
            serde_json::from_str(r#"[{"client":"c1","token":"ExponentPushToken[abc]","device":"d1"}]"#).unwrap();
        assert_eq!(before[0].address, None, "a phone saved before fixed addresses is still told");
    }

    #[test]
    fn the_desktop_tells_the_phones_its_new_address_in_one_request() {
        let home = home();
        register(&home, Some("c1"), Some(&push(TOKEN, "d1")));
        register(&home, Some("c2"), Some(&push(OTHER, "d2")));
        let (url, rx) = push_service(r#"{"data":[{"status":"ok","id":"1"},{"status":"ok","id":"2"}]}"#);
        announce_move_to(&home, &url, "https://new.trycloudflare.com");
        let request = rx.recv_timeout(Duration::from_secs(10)).unwrap();
        let body: serde_json::Value = serde_json::from_str(&request[request.find("\r\n\r\n").unwrap() + 4..]).unwrap();
        assert_eq!(body.as_array().map(Vec::len), Some(2), "one batch for every phone");
        assert_eq!(body[0]["data"], serde_json::json!({ "device": "d1", "moved": "https://new.trycloudflare.com" }));
        assert_eq!(body[1]["to"], OTHER);
        assert_eq!(phones(&home).len(), 2);
        std::fs::remove_dir_all(home.root()).unwrap();
    }

    #[test]
    fn without_phones_a_new_address_is_not_announced() {
        let home = home();
        announce_move_to(&home, "http://127.0.0.1:9/never", "https://new.trycloudflare.com");
        announce_move(&home, "https://new.trycloudflare.com");
        assert!(!bridge::log_path(&home).exists(), "with no phone there is no request to fail");
        std::fs::remove_dir_all(home.root()).unwrap();
    }

    #[test]
    fn without_phones_or_alerts_nothing_is_sent() {
        let home = home();
        deliver_to(&home, "http://127.0.0.1:9/never", &[alert(1, "a", AgentState::Done)], &[], &[]);
        assert!(!bridge::log_path(&home).exists(), "with no phone there is no request to fail");
        register(&home, Some("c1"), Some(&push(TOKEN, "d1")));
        deliver_to(&home, "http://127.0.0.1:9/never", &[], &[], &[]);
        assert!(!bridge::log_path(&home).exists(), "with no alert there is no request to fail");
        std::fs::remove_dir_all(home.root()).unwrap();
    }
}
