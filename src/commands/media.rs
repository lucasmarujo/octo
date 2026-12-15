use std::io;

use clap::Subcommand;

use super::local::refused;
use crate::cli::print_json;
use crate::media::{self, Action, Level, Playback, Seek, Source, Status};
use crate::paths::Home;

#[derive(Subcommand, Debug, PartialEq, Eq)]
pub enum MediaCommand {
    #[command(about = "List what is playing on this computer (each app or browser that shows media controls)")]
    Sources,
    #[command(about = "Show the track of the source Octo controls, its position and volume")]
    Status {
        #[arg(long, help = "Include the album art as a data URL (JSON only)")]
        art: bool,
    },
    #[command(about = "Choose the source the island and these commands control")]
    Select { source: String },
    #[command(about = "Play")]
    Play {
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
    #[command(about = "Pause")]
    Pause {
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
    #[command(about = "Play when paused, pause when playing")]
    Toggle {
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
    #[command(about = "Skip to the next track")]
    Next {
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
    #[command(about = "Go back to the previous track")]
    Prev {
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
    #[command(about = "Jump to a moment of the track: 1:42, 102 (seconds), +10 or -10")]
    Seek {
        #[arg(allow_hyphen_values = true, value_parser = media::parse_seek)]
        to: Seek,
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
    #[command(about = "Set the volume of the source's app (0 to 100, +5 or -5); in a browser it applies to every tab")]
    Volume {
        #[arg(allow_hyphen_values = true, value_parser = media::parse_level)]
        level: Level,
        #[arg(long, help = "Control this source instead of the selected one")]
        source: Option<String>,
    },
}

fn playback_word(playback: Playback) -> &'static str {
    match playback {
        Playback::Playing => "playing",
        Playback::Paused => "paused",
        Playback::Stopped => "stopped",
    }
}

fn describe(source: &Source) -> String {
    let mark = if source.selected { "*" } else { " " };
    let by = if source.artist.is_empty() { String::new() } else { format!(" - {}", source.artist) };
    let app = source.site.as_ref().map_or_else(|| source.app.clone(), |site| format!("{} · {site}", source.app));
    let head = format!("{mark} {} ({app}) {}", source.id, playback_word(source.playback));
    if source.title.is_empty() { format!("{head}{by}") } else { format!("{head}: {}{by}", source.title) }
}

fn print_sources(status: &Status, json: bool) -> io::Result<()> {
    if json {
        return print_json(&status.sources);
    }
    if !status.available {
        println!("media control is not available on this system");
    }
    if status.available && status.sources.is_empty() {
        println!("nothing is playing");
    }
    for source in &status.sources {
        println!("{}", describe(source));
    }
    Ok(())
}

fn print_status(status: &Status, json: bool) -> io::Result<()> {
    if json {
        return print_json(status);
    }
    let Some(source) = status.selected() else {
        println!(
            "{}",
            if status.available { "nothing is playing" } else { "media control is not available on this system" }
        );
        return Ok(());
    };
    println!("{}", describe(source));
    if !source.album.is_empty() {
        println!("album {}", source.album);
    }
    if let (Some(at), Some(end)) = (source.position_ms, source.duration_ms) {
        println!("at {} of {}", media::clock(at), media::clock(end));
    }
    if let Some(volume) = source.volume {
        let note = if source.browser { format!(" (every {} tab)", source.app) } else { String::new() };
        println!("volume {volume}%{note}");
    }
    Ok(())
}

fn control(home: &Home, source: Option<String>, action: Action, json: bool) -> io::Result<()> {
    print_status(&media::act(home, source.as_deref(), action).map_err(refused)?, json)
}

impl MediaCommand {
    pub fn run(self, home: &Home, json: bool) -> io::Result<()> {
        match self {
            MediaCommand::Sources => print_sources(&media::status(home, false).map_err(refused)?, json),
            MediaCommand::Status { art } => print_status(&media::status(home, art && json).map_err(refused)?, json),
            MediaCommand::Select { source } => print_status(&media::select(home, &source).map_err(refused)?, json),
            MediaCommand::Play { source } => control(home, source, Action::Play, json),
            MediaCommand::Pause { source } => control(home, source, Action::Pause, json),
            MediaCommand::Toggle { source } => control(home, source, Action::Toggle, json),
            MediaCommand::Next { source } => control(home, source, Action::Next, json),
            MediaCommand::Prev { source } => control(home, source, Action::Previous, json),
            MediaCommand::Seek { to, source } => control(home, source, Action::Seek(to), json),
            MediaCommand::Volume { level, source } => control(home, source, Action::Volume(level), json),
        }
    }
}

#[cfg(test)]
mod tests {
    use clap::Parser;

    use super::*;

    #[derive(Parser)]
    struct Probe {
        #[command(subcommand)]
        media: MediaCommand,
    }

    fn parsed(args: &[&str]) -> MediaCommand {
        let mut line = vec!["media"];
        line.extend_from_slice(args);
        Probe::try_parse_from(line).unwrap().media
    }

    #[test]
    fn every_player_button_is_a_command() {
        assert_eq!(parsed(&["toggle"]), MediaCommand::Toggle { source: None });
        assert_eq!(parsed(&["next", "--source", "Chrome"]), MediaCommand::Next { source: Some("Chrome".into()) });
        assert_eq!(parsed(&["prev"]), MediaCommand::Prev { source: None });
        assert_eq!(parsed(&["seek", "1:42"]), MediaCommand::Seek { to: Seek::To(102_000), source: None });
        assert_eq!(parsed(&["seek", "-10"]), MediaCommand::Seek { to: Seek::By(-10_000), source: None });
        assert_eq!(parsed(&["volume", "-5"]), MediaCommand::Volume { level: Level::By(-5), source: None });
        assert_eq!(parsed(&["volume", "64"]), MediaCommand::Volume { level: Level::To(64), source: None });
        assert_eq!(parsed(&["select", "Spotify.exe"]), MediaCommand::Select { source: "Spotify.exe".into() });
        assert_eq!(parsed(&["status", "--art"]), MediaCommand::Status { art: true });
        assert_eq!(parsed(&["sources"]), MediaCommand::Sources);
        assert!(Probe::try_parse_from(["media", "volume", "120"]).is_err());
        assert!(Probe::try_parse_from(["media", "seek", "soon"]).is_err());
    }

    #[test]
    fn a_source_line_says_which_one_is_controlled() {
        let source = Source {
            id: "Spotify.exe".into(),
            app: "Spotify".into(),
            browser: false,
            title: "Eclipse".into(),
            artist: "Luna Vale".into(),
            album: String::new(),
            playback: Playback::Playing,
            position_ms: None,
            duration_ms: None,
            volume: None,
            can: media::Abilities::default(),
            selected: true,
            site: None,
        };
        assert_eq!(describe(&source), "* Spotify.exe (Spotify) playing: Eclipse - Luna Vale");
        assert_eq!(
            describe(&Source { selected: false, artist: String::new(), ..source.clone() }),
            "  Spotify.exe (Spotify) playing: Eclipse"
        );
        assert_eq!(
            describe(&Source { title: String::new(), artist: String::new(), ..source.clone() }),
            "* Spotify.exe (Spotify) playing",
            "a player that names no track"
        );
        let video =
            Source { id: "Chrome".into(), app: "Chrome".into(), browser: true, site: Some("YouTube".into()), ..source };
        assert_eq!(
            describe(&video),
            "* Chrome (Chrome · YouTube) playing: Eclipse - Luna Vale",
            "a browser names the site it plays from"
        );
    }
}
