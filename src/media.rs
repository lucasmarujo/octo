use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::fsutil;
use crate::paths::Home;
use crate::util::now_ms;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

pub const AVAILABLE: bool = cfg!(any(windows, target_os = "macos"));

const SELECTION_FILE: &str = "media-source.json";
const MAX_PERCENT: u8 = 100;
const UNAVAILABLE: &str = "media control is not available on this system";
const MS_PER_SECOND: u64 = 1000;
const SECONDS_PER_MINUTE: u64 = 60;

const SITES: &[&str] = &["YouTube Music", "YouTube", "Twitch", "SoundCloud", "Spotify", "Deezer", "Netflix"];

const APPS: &[(&str, &str, bool)] = &[
    ("chrome", "Chrome", true),
    ("msedge", "Edge", true),
    ("308046b0af4a39cb", "Firefox", true),
    ("firefox", "Firefox", true),
    ("brave", "Brave", true),
    ("opera", "Opera", true),
    ("vivaldi", "Vivaldi", true),
    ("arc", "Arc", true),
    ("safari", "Safari", true),
    ("spotify", "Spotify", false),
    ("music", "Music", false),
    ("microsoft.zunemusic", "Media Player", false),
    ("vlc", "VLC", false),
];

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Playback {
    Playing,
    Paused,
    #[default]
    Stopped,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Abilities {
    pub play: bool,
    pub pause: bool,
    pub next: bool,
    pub previous: bool,
    pub seek: bool,
    pub volume: bool,
}

#[derive(Clone, Debug, PartialEq, Default)]
pub(crate) struct Session {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) artist: String,
    pub(crate) album: String,
    pub(crate) playback: Playback,
    pub(crate) position_ms: Option<u64>,
    pub(crate) duration_ms: Option<u64>,
    pub(crate) abilities: Abilities,
    pub(crate) current: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub id: String,
    pub app: String,
    pub browser: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub playback: Playback,
    pub position_ms: Option<u64>,
    pub duration_ms: Option<u64>,
    pub volume: Option<u8>,
    pub can: Abilities,
    pub selected: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub site: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub available: bool,
    pub sampled_at: u64,
    pub sources: Vec<Source>,
    pub art: Option<String>,
}

impl Status {
    pub fn selected(&self) -> Option<&Source> {
        self.sources.iter().find(|source| source.selected)
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "kind", content = "value")]
pub enum Seek {
    To(u64),
    By(i64),
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "kind", content = "value")]
pub enum Level {
    To(u8),
    By(i16),
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "action", content = "value")]
pub enum Action {
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    Seek(Seek),
    Volume(Level),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Control {
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    SeekTo(u64),
}

pub(crate) trait Backend {
    fn sessions(&self) -> Result<Vec<Session>, String>;
    fn volume(&self, id: &str) -> Option<f32>;
    fn art(&self, id: &str) -> Option<String>;
    fn control(&self, id: &str, control: Control) -> Result<(), String>;
    fn set_volume(&self, id: &str, level: f32) -> Result<(), String>;
    fn window_titles(&self) -> Vec<String> {
        Vec::new()
    }
}

#[derive(Serialize, Deserialize, Default)]
struct Selection {
    source: Option<String>,
}

pub fn app_of(id: &str) -> (String, bool) {
    let name = id.rsplit('!').next().unwrap_or(id);
    let name = name.strip_suffix(".exe").or_else(|| name.strip_suffix(".EXE")).unwrap_or(name);
    let key = name.to_lowercase();
    let package = id.split('!').next().unwrap_or(id).to_lowercase();
    APPS.iter()
        .find(|(known, _, _)| key == *known || package.starts_with(known) || package.contains(&format!(".{known}")))
        .map_or_else(|| (name.to_string(), false), |(_, label, browser)| (label.to_string(), *browser))
}

pub fn site_of(title: &str, windows: &[String]) -> Option<String> {
    if title.is_empty() {
        return None;
    }
    windows.iter().find_map(|window| {
        let rest = &window[window.find(title)? + title.len()..];
        SITES.iter().find(|site| rest.starts_with(&format!(" - {site}"))).map(|site| (*site).to_string())
    })
}

pub fn parse_seek(text: &str) -> Result<Seek, String> {
    let text = text.trim();
    let wrong = || format!("{text} is not a time: use 1:42, 102 (seconds), +10 or -10");
    if let Some(rest) = text.strip_prefix('+') {
        return clock_ms(rest).map(|ms| Seek::By(ms as i64)).ok_or_else(wrong);
    }
    if let Some(rest) = text.strip_prefix('-') {
        return clock_ms(rest).map(|ms| Seek::By(-(ms as i64))).ok_or_else(wrong);
    }
    clock_ms(text).map(Seek::To).ok_or_else(wrong)
}

fn clock_ms(text: &str) -> Option<u64> {
    if text.is_empty() {
        return None;
    }
    let mut seconds = 0u64;
    let parts: Vec<&str> = text.split(':').collect();
    if parts.len() > 3 {
        return None;
    }
    for (index, part) in parts.iter().enumerate() {
        let value: u64 = part.parse().ok()?;
        if index > 0 && value >= SECONDS_PER_MINUTE {
            return None;
        }
        seconds = seconds.checked_mul(SECONDS_PER_MINUTE)?.checked_add(value)?;
    }
    seconds.checked_mul(MS_PER_SECOND)
}

pub fn parse_level(text: &str) -> Result<Level, String> {
    let text = text.trim().trim_end_matches('%');
    let wrong = || format!("{text} is not a volume: use 0 to 100, +5 or -5");
    if let Some(rest) = text.strip_prefix('+') {
        return rest
            .parse::<u8>()
            .ok()
            .filter(|step| *step <= MAX_PERCENT)
            .map(|step| Level::By(i16::from(step)))
            .ok_or_else(wrong);
    }
    if let Some(rest) = text.strip_prefix('-') {
        return rest
            .parse::<u8>()
            .ok()
            .filter(|step| *step <= MAX_PERCENT)
            .map(|step| Level::By(-i16::from(step)))
            .ok_or_else(wrong);
    }
    text.parse::<u8>().ok().filter(|level| *level <= MAX_PERCENT).map(Level::To).ok_or_else(wrong)
}

pub fn clock(ms: u64) -> String {
    let seconds = ms / MS_PER_SECOND;
    let (hours, minutes) = (seconds / 3600, seconds / SECONDS_PER_MINUTE % SECONDS_PER_MINUTE);
    if hours > 0 {
        return format!("{hours}:{minutes:02}:{:02}", seconds % SECONDS_PER_MINUTE);
    }
    format!("{minutes}:{:02}", seconds % SECONDS_PER_MINUTE)
}

fn percent(level: f32) -> u8 {
    (level.clamp(0.0, 1.0) * f32::from(MAX_PERCENT)).round() as u8
}

fn chosen(sessions: &[Session], saved: Option<&str>) -> Option<usize> {
    saved
        .and_then(|saved| sessions.iter().position(|session| session.id == saved))
        .or_else(|| sessions.iter().position(|session| session.current))
        .or_else(|| sessions.iter().position(|session| session.playback == Playback::Playing))
        .or(if sessions.is_empty() { None } else { Some(0) })
}

fn source_of(session: Session, selected: bool, volume: Option<f32>, windows: &[String]) -> Source {
    let (app, browser) = app_of(&session.id);
    let site = if browser { site_of(&session.title, windows) } else { None };
    Source {
        site,
        app,
        browser,
        title: session.title,
        artist: session.artist,
        album: session.album,
        playback: session.playback,
        position_ms: session.position_ms,
        duration_ms: session.duration_ms,
        volume: volume.map(percent),
        can: Abilities { volume: volume.is_some(), ..session.abilities },
        selected,
        id: session.id,
    }
}

fn status_with(backend: &impl Backend, saved: Option<&str>, art: bool, now: u64) -> Result<Status, String> {
    let sessions = backend.sessions()?;
    let pick = chosen(&sessions, saved);
    let windows =
        if sessions.iter().any(|session| app_of(&session.id).1) { backend.window_titles() } else { Vec::new() };
    let mut picked_art = None;
    let sources = sessions
        .into_iter()
        .enumerate()
        .map(|(index, session)| {
            let selected = Some(index) == pick;
            let volume = if selected { backend.volume(&session.id) } else { None };
            if selected && art {
                picked_art = backend.art(&session.id);
            }
            source_of(session, selected, volume, &windows)
        })
        .collect();
    Ok(Status { available: true, sampled_at: now, sources, art: picked_art })
}

fn refuse(can: bool, what: &str, source: &Source) -> Result<(), String> {
    if can { Ok(()) } else { Err(format!("{} does not let Octo {what}", source.app)) }
}

fn act_with(backend: &impl Backend, saved: Option<&str>, source: Option<&str>, action: Action) -> Result<(), String> {
    let status = status_with(backend, source.or(saved), false, now_ms())?;
    let target = match source {
        Some(id) => status.sources.iter().find(|candidate| candidate.id == id),
        None => status.selected(),
    }
    .ok_or_else(|| match source {
        Some(id) => format!("no media source {id} is playing"),
        None => "nothing is playing".to_string(),
    })?;
    let can = target.can;
    match action {
        Action::Play => refuse(can.play, "play", target).and_then(|()| backend.control(&target.id, Control::Play)),
        Action::Pause => refuse(can.pause, "pause", target).and_then(|()| backend.control(&target.id, Control::Pause)),
        Action::Toggle => refuse(can.play || can.pause, "play or pause", target)
            .and_then(|()| backend.control(&target.id, Control::Toggle)),
        Action::Next => {
            refuse(can.next, "skip ahead", target).and_then(|()| backend.control(&target.id, Control::Next))
        }
        Action::Previous => {
            refuse(can.previous, "go back", target).and_then(|()| backend.control(&target.id, Control::Previous))
        }
        Action::Seek(seek) => {
            refuse(can.seek, "seek", target)?;
            backend.control(&target.id, Control::SeekTo(seek_target(seek, target.position_ms, target.duration_ms)))
        }
        Action::Volume(level) => {
            refuse(can.volume, "change its volume", target)?;
            let wanted = level_target(level, target.volume.unwrap_or_default());
            backend.set_volume(&target.id, f32::from(wanted) / f32::from(MAX_PERCENT))
        }
    }
}

fn seek_target(seek: Seek, position: Option<u64>, duration: Option<u64>) -> u64 {
    let wanted = match seek {
        Seek::To(at) => at,
        Seek::By(step) => position.unwrap_or_default().saturating_add_signed(step),
    };
    duration.filter(|end| *end > 0).map_or(wanted, |end| wanted.min(end))
}

fn level_target(level: Level, current: u8) -> u8 {
    match level {
        Level::To(at) => at.min(MAX_PERCENT),
        Level::By(step) => (i16::from(current) + step).clamp(0, i16::from(MAX_PERCENT)) as u8,
    }
}

fn selection_file(home: &Home) -> PathBuf {
    home.root().join(SELECTION_FILE)
}

fn saved(home: &Home) -> Option<String> {
    fsutil::read_json_opt::<Selection>(&selection_file(home)).ok().flatten().and_then(|selection| selection.source)
}

#[cfg(windows)]
fn system() -> Option<windows::System> {
    Some(windows::System)
}

#[cfg(target_os = "macos")]
fn system() -> Option<macos::System> {
    Some(macos::System)
}

#[cfg(not(any(windows, target_os = "macos")))]
fn system() -> Option<Unsupported> {
    None
}

#[cfg(not(any(windows, target_os = "macos")))]
enum Unsupported {}

#[cfg(not(any(windows, target_os = "macos")))]
impl Backend for Unsupported {
    fn sessions(&self) -> Result<Vec<Session>, String> {
        match *self {}
    }

    fn volume(&self, _: &str) -> Option<f32> {
        match *self {}
    }

    fn art(&self, _: &str) -> Option<String> {
        match *self {}
    }

    fn control(&self, _: &str, _: Control) -> Result<(), String> {
        match *self {}
    }

    fn set_volume(&self, _: &str, _: f32) -> Result<(), String> {
        match *self {}
    }
}

pub fn status(home: &Home, art: bool) -> Result<Status, String> {
    match system() {
        Some(backend) => status_with(&backend, saved(home).as_deref(), art, now_ms()),
        None => Ok(Status { sampled_at: now_ms(), ..Status::default() }),
    }
}

pub fn act(home: &Home, source: Option<&str>, action: Action) -> Result<Status, String> {
    let backend = system().ok_or_else(|| UNAVAILABLE.to_string())?;
    act_with(&backend, saved(home).as_deref(), source, action)?;
    status_with(&backend, saved(home).as_deref(), false, now_ms())
}

pub fn select(home: &Home, source: &str) -> Result<Status, String> {
    let backend = system().ok_or_else(|| UNAVAILABLE.to_string())?;
    let sessions = backend.sessions()?;
    if !sessions.iter().any(|session| session.id == source) {
        return Err(format!("no media source {source} is playing; see octo media sources"));
    }
    fsutil::write_json_atomic(&selection_file(home), &Selection { source: Some(source.to_string()) })
        .map_err(|err| err.to_string())?;
    status_with(&backend, Some(source), false, now_ms())
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use super::*;

    #[derive(Default)]
    struct Fake {
        sessions: Vec<Session>,
        volumes: Vec<(String, f32)>,
        windows: Vec<String>,
        calls: RefCell<Vec<String>>,
    }

    impl Backend for Fake {
        fn sessions(&self) -> Result<Vec<Session>, String> {
            self.calls.borrow_mut().push("sessions".into());
            Ok(self.sessions.clone())
        }

        fn volume(&self, id: &str) -> Option<f32> {
            self.calls.borrow_mut().push(format!("volume {id}"));
            self.volumes.iter().find(|(known, _)| known == id).map(|(_, level)| *level)
        }

        fn art(&self, id: &str) -> Option<String> {
            self.calls.borrow_mut().push(format!("art {id}"));
            Some(format!("data:image/png;base64,{id}"))
        }

        fn control(&self, id: &str, control: Control) -> Result<(), String> {
            self.calls.borrow_mut().push(format!("{control:?} {id}"));
            Ok(())
        }

        fn set_volume(&self, id: &str, level: f32) -> Result<(), String> {
            self.calls.borrow_mut().push(format!("set {id} {level:.2}"));
            Ok(())
        }

        fn window_titles(&self) -> Vec<String> {
            self.calls.borrow_mut().push("windows".into());
            self.windows.clone()
        }
    }

    const EVERYTHING: Abilities =
        Abilities { play: true, pause: true, next: true, previous: true, seek: true, volume: false };

    fn session(id: &str, playback: Playback, current: bool) -> Session {
        Session {
            id: id.into(),
            title: format!("{id} track"),
            playback,
            position_ms: Some(102_000),
            duration_ms: Some(241_000),
            abilities: EVERYTHING,
            current,
            ..Session::default()
        }
    }

    fn fake() -> Fake {
        Fake {
            sessions: vec![
                session("Spotify.exe", Playback::Playing, true),
                session("Chrome", Playback::Paused, false),
                session("308046B0AF4A39CB", Playback::Paused, false),
            ],
            volumes: vec![("Spotify.exe".into(), 0.64), ("Chrome".into(), 0.42)],
            ..Fake::default()
        }
    }

    #[test]
    fn a_browser_source_names_the_site_its_window_shows() {
        let windows = vec!["Inbox - Mail".to_string(), "(3) Chrome track - YouTube - Google Chrome".to_string()];
        assert_eq!(site_of("Chrome track", &windows), Some("YouTube".into()));
        assert_eq!(
            site_of("Song", &["Song - YouTube Music - Microsoft Edge".to_string()]),
            Some("YouTube Music".into())
        );
        assert_eq!(
            site_of("Chrome track", &["Chrome track - Some blog".to_string()]),
            None,
            "an unknown site keeps the browser"
        );
        assert_eq!(site_of("", &windows), None, "a player without a title matches nothing");
        let backend = Fake { windows, ..fake() };
        let status = status_with(&backend, None, false, 0).unwrap();
        let sites: Vec<_> = status.sources.iter().map(|source| source.site.as_deref()).collect();
        assert_eq!(sites, [None, Some("YouTube"), None], "only browsers get a site");
        assert_eq!(
            backend.calls.borrow().iter().filter(|call| *call == "windows").count(),
            1,
            "the windows are read once for every source"
        );
        let only_apps = Fake { sessions: vec![session("Spotify.exe", Playback::Playing, true)], ..Fake::default() };
        status_with(&only_apps, None, false, 0).unwrap();
        assert!(!only_apps.calls.borrow().contains(&"windows".to_string()), "no browser, no window read");
    }

    #[test]
    fn the_app_and_whether_it_is_a_browser_come_from_the_session_id() {
        assert_eq!(app_of("Spotify.exe"), ("Spotify".into(), false));
        assert_eq!(app_of("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), ("Spotify".into(), false));
        assert_eq!(app_of("Chrome"), ("Chrome".into(), true));
        assert_eq!(app_of("MSEdge"), ("Edge".into(), true));
        assert_eq!(app_of("308046B0AF4A39CB"), ("Firefox".into(), true));
        assert_eq!(app_of("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"), ("Media Player".into(), false));
        assert_eq!(app_of("Music"), ("Music".into(), false));
        assert_eq!(app_of("foobar2000.exe"), ("foobar2000".into(), false), "an unknown app keeps its own name");
    }

    #[test]
    fn the_saved_source_wins_then_the_one_the_system_calls_current() {
        let sessions = fake().sessions;
        assert_eq!(chosen(&sessions, Some("Chrome")), Some(1));
        assert_eq!(chosen(&sessions, Some("gone")), Some(0), "a source that stopped falls back to the current one");
        assert_eq!(chosen(&sessions, None), Some(0));
        let no_current: Vec<Session> =
            sessions.iter().map(|session| Session { current: false, ..session.clone() }).collect();
        assert_eq!(chosen(&no_current[1..], None), Some(0), "with nothing playing the first one is picked");
        assert_eq!(chosen(&[], Some("Chrome")), None);
    }

    #[test]
    fn the_status_reads_volume_and_art_only_for_the_selected_source() {
        let backend = fake();
        let status = status_with(&backend, Some("Chrome"), true, 7).unwrap();
        assert_eq!(status.sampled_at, 7);
        let selected = status.selected().unwrap();
        assert_eq!((selected.app.as_str(), selected.browser, selected.volume), ("Chrome", true, Some(42)));
        assert!(selected.can.volume);
        assert_eq!(status.art.as_deref(), Some("data:image/png;base64,Chrome"));
        assert!(status.sources.iter().filter(|source| !source.selected).all(|source| source.volume.is_none()));
        assert_eq!(
            *backend.calls.borrow(),
            ["sessions", "windows", "volume Chrome", "art Chrome"],
            "one read of each, not one per source"
        );
        let without_art = status_with(&backend, None, false, 7).unwrap();
        assert_eq!(without_art.art, None);
        let firefox = status_with(&backend, Some("308046B0AF4A39CB"), false, 7).unwrap();
        assert!(!firefox.selected().unwrap().can.volume, "a source whose audio was not found cannot change volume");
    }

    #[test]
    fn actions_go_to_the_selected_source_or_the_one_asked_for() {
        let backend = fake();
        act_with(&backend, Some("Chrome"), None, Action::Toggle).unwrap();
        act_with(&backend, Some("Chrome"), Some("Spotify.exe"), Action::Next).unwrap();
        act_with(&backend, None, None, Action::Seek(Seek::By(-10_000))).unwrap();
        act_with(&backend, None, None, Action::Seek(Seek::To(999_000))).unwrap();
        act_with(&backend, None, None, Action::Volume(Level::By(5))).unwrap();
        let calls: Vec<String> = backend
            .calls
            .borrow()
            .iter()
            .filter(|call| !call.starts_with("sessions") && !call.starts_with("volume") && *call != "windows")
            .cloned()
            .collect();
        assert_eq!(
            calls,
            [
                "Toggle Chrome",
                "Next Spotify.exe",
                "SeekTo(92000) Spotify.exe",
                "SeekTo(241000) Spotify.exe",
                "set Spotify.exe 0.69"
            ]
        );
    }

    #[test]
    fn a_command_the_source_does_not_offer_is_refused_before_reaching_it() {
        let mut backend = fake();
        backend.sessions[0].abilities = Abilities { play: true, pause: true, ..Abilities::default() };
        assert_eq!(act_with(&backend, None, None, Action::Next).unwrap_err(), "Spotify does not let Octo skip ahead");
        assert_eq!(
            act_with(&backend, None, None, Action::Seek(Seek::To(0))).unwrap_err(),
            "Spotify does not let Octo seek"
        );
        assert_eq!(
            act_with(&backend, None, Some("308046B0AF4A39CB"), Action::Volume(Level::To(10))).unwrap_err(),
            "Firefox does not let Octo change its volume"
        );
        assert_eq!(
            act_with(&backend, None, Some("gone"), Action::Play).unwrap_err(),
            "no media source gone is playing"
        );
        assert_eq!(act_with(&Fake::default(), None, None, Action::Play).unwrap_err(), "nothing is playing");
        assert!(!backend.calls.borrow().iter().any(|call| call.starts_with("Next") || call.starts_with("set")));
    }

    #[test]
    fn times_and_volumes_are_read_the_way_people_type_them() {
        assert_eq!(parse_seek("1:42"), Ok(Seek::To(102_000)));
        assert_eq!(parse_seek("102"), Ok(Seek::To(102_000)));
        assert_eq!(parse_seek("1:02:03"), Ok(Seek::To(3_723_000)));
        assert_eq!(parse_seek("+10"), Ok(Seek::By(10_000)));
        assert_eq!(parse_seek("-0:30"), Ok(Seek::By(-30_000)));
        for wrong in ["", "1:60", "a", "1::2", "1:2:3:4", "+"] {
            assert!(parse_seek(wrong).is_err(), "{wrong}");
        }
        assert_eq!(parse_level("64"), Ok(Level::To(64)));
        assert_eq!(parse_level("64%"), Ok(Level::To(64)));
        assert_eq!(parse_level("+5"), Ok(Level::By(5)));
        assert_eq!(parse_level("-5"), Ok(Level::By(-5)));
        for wrong in ["101", "-101", "x", ""] {
            assert!(parse_level(wrong).is_err(), "{wrong}");
        }
        assert_eq!(level_target(Level::By(-20), 10), 0);
        assert_eq!(level_target(Level::By(20), 95), 100);
        assert_eq!(seek_target(Seek::By(-200_000), Some(102_000), Some(241_000)), 0);
        assert_eq!(seek_target(Seek::To(5_000), None, None), 5_000);
        assert_eq!(clock(102_000), "1:42");
        assert_eq!(clock(3_723_000), "1:02:03");
    }

    #[test]
    fn actions_travel_to_the_desktop_as_tagged_json() {
        let action: Action = serde_json::from_str(r#"{"action":"seek","value":{"kind":"to","value":102000}}"#).unwrap();
        assert_eq!(action, Action::Seek(Seek::To(102_000)));
        let action: Action = serde_json::from_str(r#"{"action":"volume","value":{"kind":"by","value":-5}}"#).unwrap();
        assert_eq!(action, Action::Volume(Level::By(-5)));
        assert_eq!(serde_json::from_str::<Action>(r#"{"action":"toggle"}"#).unwrap(), Action::Toggle);
    }

    #[test]
    fn the_status_is_sent_in_camel_case() {
        let status = status_with(&fake(), None, false, 1).unwrap();
        let json = serde_json::to_value(&status).unwrap();
        assert_eq!(json["sampledAt"], 1);
        assert_eq!(json["sources"][0]["positionMs"], 102_000);
        assert_eq!(json["sources"][0]["playback"], "playing");
        assert_eq!(json["sources"][0]["can"]["previous"], true);
    }
}
