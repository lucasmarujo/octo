use std::process::Command;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use super::{Abilities, Backend, Control, Playback, Session};

const PLAYERS: [Player; 2] = [
    Player { app: "Spotify", duration_unit_ms: 1, artwork: true },
    Player { app: "Music", duration_unit_ms: 1000, artwork: false },
];
const FIELD: char = '\t';
const FIELDS: usize = 8;
const MS_PER_SECOND: f64 = 1000.0;
const MAX_PERCENT: f32 = 100.0;
const ART_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_ART_BYTES: u64 = 2 * 1024 * 1024;
const ART_HOST: &str = "https://i.scdn.co/";
const DEFAULT_ART_TYPE: &str = "image/jpeg";

pub(crate) struct System;

#[derive(Clone, Copy)]
struct Player {
    app: &'static str,
    duration_unit_ms: u64,
    artwork: bool,
}

fn player(id: &str) -> Result<Player, String> {
    PLAYERS.into_iter().find(|player| player.app == id).ok_or_else(|| format!("no media source {id} is playing"))
}

fn run(script: &str) -> Result<String, String> {
    let output = Command::new("osascript").arg("-e").arg(script).output().map_err(|err| err.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim_end_matches('\n').to_string())
}

fn status_script(player: Player) -> String {
    let artwork = if player.artwork { "artwork url of t" } else { "\"\"" };
    format!(
        "if application \"{app}\" is running then\n\
         tell application \"{app}\"\n\
         set s to player state as string\n\
         if s is \"stopped\" then return \"stopped\"\n\
         set t to current track\n\
         return s & tab & (name of t) & tab & (artist of t) & tab & (album of t) & tab & (player position as string) & tab & ((duration of t) as string) & tab & (sound volume as string) & tab & {artwork}\n\
         end tell\n\
         end if\n\
         return \"\"",
        app = player.app
    )
}

fn number(text: &str) -> Option<f64> {
    text.trim().replace(',', ".").parse::<f64>().ok().filter(|value| value.is_finite() && *value >= 0.0)
}

pub(crate) fn parse(app: &str, duration_unit_ms: u64, line: &str) -> Option<(Session, Option<f32>, String)> {
    let fields: Vec<&str> = line.split(FIELD).collect();
    if fields.len() < FIELDS {
        return None;
    }
    let playback = match fields[0] {
        "playing" => Playback::Playing,
        "paused" => Playback::Paused,
        _ => return None,
    };
    let duration_ms =
        number(fields[5]).map(|value| (value * duration_unit_ms as f64).round() as u64).filter(|ms| *ms > 0);
    let position_ms = number(fields[4]).map(|seconds| (seconds * MS_PER_SECOND).round() as u64);
    let volume = number(fields[6]).map(|percent| (percent as f32 / MAX_PERCENT).clamp(0.0, 1.0));
    let session = Session {
        id: app.to_string(),
        title: fields[1].to_string(),
        artist: fields[2].to_string(),
        album: fields[3].to_string(),
        playback,
        position_ms: position_ms.map(|at| duration_ms.map_or(at, |end| at.min(end))),
        duration_ms,
        abilities: Abilities {
            play: true,
            pause: true,
            next: true,
            previous: true,
            seek: duration_ms.is_some(),
            volume: false,
        },
        current: false,
    };
    Some((session, volume, fields[7].trim().to_string()))
}

fn read(player: Player) -> Option<(Session, Option<f32>, String)> {
    parse(player.app, player.duration_unit_ms, &run(&status_script(player)).ok()?)
}

fn command_script(app: &str, control: Control) -> String {
    let verb = match control {
        Control::Play => "play".to_string(),
        Control::Pause => "pause".to_string(),
        Control::Toggle => "playpause".to_string(),
        Control::Next => "next track".to_string(),
        Control::Previous => "previous track".to_string(),
        Control::SeekTo(ms) => format!("set player position to {}", ms as f64 / MS_PER_SECOND),
    };
    format!("tell application \"{app}\" to {verb}")
}

fn fetch_art(url: &str) -> Option<String> {
    if !url.starts_with(ART_HOST) {
        return None;
    }
    let agent: ureq::Agent =
        ureq::Agent::config_builder().timeout_global(Some(ART_TIMEOUT)).https_only(true).build().into();
    let mut response = agent.get(url).call().ok()?;
    let kind = response.headers().get("content-type").and_then(|kind| kind.to_str().ok()).unwrap_or_default();
    let kind = if kind.starts_with("image/") { kind.to_string() } else { DEFAULT_ART_TYPE.to_string() };
    let bytes = response.body_mut().with_config().limit(MAX_ART_BYTES).read_to_vec().ok()?;
    Some(format!("data:{kind};base64,{}", STANDARD.encode(bytes)))
}

impl Backend for System {
    fn sessions(&self) -> Result<Vec<Session>, String> {
        let mut sessions: Vec<Session> = PLAYERS.into_iter().filter_map(read).map(|(session, _, _)| session).collect();
        if let Some(playing) = sessions.iter_mut().find(|session| session.playback == Playback::Playing) {
            playing.current = true;
        }
        Ok(sessions)
    }

    fn volume(&self, id: &str) -> Option<f32> {
        read(player(id).ok()?)?.1
    }

    fn art(&self, id: &str) -> Option<String> {
        let player = player(id).ok()?;
        if !player.artwork {
            return None;
        }
        fetch_art(&read(player)?.2)
    }

    fn control(&self, id: &str, control: Control) -> Result<(), String> {
        run(&command_script(player(id)?.app, control)).map(drop)
    }

    fn set_volume(&self, id: &str, level: f32) -> Result<(), String> {
        let percent = (level.clamp(0.0, 1.0) * MAX_PERCENT).round();
        run(&format!("tell application \"{}\" to set sound volume to {percent}", player(id)?.app)).map(drop)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spotify_reports_milliseconds_and_music_seconds_whatever_the_decimal_mark() {
        let (spotify, volume, art) = parse(
            "Spotify",
            1,
            "playing\tEclipse\tLuna Vale\tAfter Hours\t102,5\t241000\t64\thttps://i.scdn.co/image/ab",
        )
        .unwrap();
        assert_eq!((spotify.position_ms, spotify.duration_ms), (Some(102_500), Some(241_000)));
        assert_eq!(
            (spotify.title.as_str(), spotify.artist.as_str(), spotify.album.as_str()),
            ("Eclipse", "Luna Vale", "After Hours")
        );
        assert_eq!(volume, Some(0.64));
        assert_eq!(art, "https://i.scdn.co/image/ab");
        let (music, _, _) = parse("Music", 1000, "paused\tSong\tBand\tRecord\t3.25\t200.5\t30\t").unwrap();
        assert_eq!(
            (music.playback, music.position_ms, music.duration_ms),
            (Playback::Paused, Some(3_250), Some(200_500))
        );
        assert!(music.abilities.seek);
    }

    #[test]
    fn a_stopped_or_closed_player_is_not_a_source() {
        assert!(parse("Spotify", 1, "stopped").is_none());
        assert!(parse("Spotify", 1, "").is_none());
        assert!(parse("Music", 1000, "fast forwarding\ta\tb\tc\t1\t2\t3\t").is_none());
    }

    #[test]
    fn commands_are_said_the_way_each_app_understands_them() {
        assert_eq!(command_script("Spotify", Control::Toggle), "tell application \"Spotify\" to playpause");
        assert_eq!(
            command_script("Music", Control::SeekTo(102_500)),
            "tell application \"Music\" to set player position to 102.5"
        );
        assert!(fetch_art("http://example.com/a.png").is_none(), "only Spotify's own image host is fetched");
    }
}
