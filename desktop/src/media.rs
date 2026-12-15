use std::thread;
use std::time::Duration;

use orkai::media::{self, Action, Status};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::link::Link;

const EVENT: &str = "island-media";
const ISLAND: &str = "island";
const POLL: Duration = Duration::from_secs(3);
const ART_TRIES: u8 = 3;

#[derive(Default)]
struct Art {
    key: String,
    tries: u8,
}

impl Art {
    fn wanted(&mut self, key: &str) -> bool {
        if key != self.key {
            self.key = key.to_string();
            self.tries = 0;
        }
        if key.is_empty() || self.tries >= ART_TRIES {
            return false;
        }
        self.tries += 1;
        true
    }

    fn found(&mut self) {
        self.tries = ART_TRIES;
    }
}

fn track_key(status: &Status) -> String {
    status
        .selected()
        .map(|source| serde_json::json!([source.id, source.title, source.artist, source.album]).to_string())
        .unwrap_or_default()
}

pub fn watch(app: AppHandle, alive: impl Fn() -> bool + Send + 'static) {
    if !media::AVAILABLE {
        return;
    }
    let _ = thread::Builder::new().name("orkai-desktop-media".into()).spawn(move || {
        let mut art = Art::default();
        let mut last = String::new();
        while alive() {
            let link = app.state::<Link>();
            if let Ok(mut status) = media::status(home(&link), false) {
                if art.wanted(&track_key(&status)) {
                    status.art = media::status(home(&link), true).ok().and_then(|fresh| fresh.art);
                    if status.art.is_some() {
                        art.found();
                    }
                }
                let sent = serde_json::to_string(&Status { sampled_at: 0, ..status.clone() }).unwrap_or_default();
                if sent != last || status.selected().is_some_and(|source| source.playback == media::Playback::Playing) {
                    last = sent;
                    let _ = app.emit_to(ISLAND, EVENT, &status);
                }
            }
            thread::sleep(POLL);
        }
    });
}

fn home(link: &Link) -> &orkai::paths::Home {
    link.hub().store().home()
}

#[tauri::command(async)]
pub fn media_status(link: State<'_, Link>) -> Result<Status, String> {
    media::status(home(&link), true)
}

#[tauri::command(async)]
pub fn media_select(link: State<'_, Link>, source: String) -> Result<Status, String> {
    media::select(home(&link), &source)
}

#[tauri::command(async)]
pub fn media_action(link: State<'_, Link>, action: Action, source: Option<String>) -> Result<Status, String> {
    media::act(home(&link), source.as_deref(), action)
}

#[cfg(test)]
mod tests {
    use orkai::media::{Abilities, Playback, Source};

    use super::*;

    fn status(title: &str) -> Status {
        let source = Source {
            id: "Spotify.exe".into(),
            app: "Spotify".into(),
            browser: false,
            title: title.into(),
            artist: "Luna Vale".into(),
            album: "After Hours".into(),
            playback: Playback::Playing,
            position_ms: Some(1),
            duration_ms: Some(2),
            volume: Some(64),
            can: Abilities::default(),
            selected: true,
            site: None,
        };
        Status { available: true, sampled_at: 1, sources: vec![source], art: None }
    }

    #[test]
    fn the_art_is_read_once_per_track_and_retried_a_few_times_while_the_app_has_none() {
        let mut art = Art::default();
        let eclipse = track_key(&status("Eclipse"));
        assert!(art.wanted(&eclipse));
        art.found();
        assert!(!art.wanted(&eclipse), "the same track keeps its art");
        let next = track_key(&status("Dawn"));
        assert_ne!(next, eclipse);
        assert_eq!(
            [art.wanted(&next), art.wanted(&next), art.wanted(&next), art.wanted(&next)],
            [true, true, true, false]
        );
        assert!(!art.wanted(""), "nothing playing, nothing to read");
        assert_eq!(track_key(&Status::default()), "");
    }
}
