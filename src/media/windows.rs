use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as MediaSession,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::Media::Audio::{
    IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
    eConsole, eRender,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize,
};
use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowTextLengthW, GetWindowTextW, IsWindowVisible};
use windows::core::{BOOL, Interface};

use super::{Abilities, Backend, Control, Playback, Session, app_of};
use crate::util::now_ms;

const UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;
const TICKS_PER_MS: i64 = 10_000;
const MAX_ART_BYTES: u32 = 2 * 1024 * 1024;
const DEFAULT_ART_TYPE: &str = "image/png";

pub(crate) struct System;

struct Com(bool);

impl Com {
    fn enter() -> Self {
        Self(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

fn failed(err: windows::core::Error) -> String {
    err.message()
}

fn manager() -> Result<Manager, String> {
    Manager::RequestAsync().and_then(|request| request.get()).map_err(failed)
}

fn find(manager: &Manager, id: &str) -> Result<MediaSession, String> {
    manager
        .GetSessions()
        .map_err(failed)?
        .into_iter()
        .find(|session| session.SourceAppUserModelId().is_ok_and(|known| known == id))
        .ok_or_else(|| format!("no media source {id} is playing"))
}

pub(crate) fn unix_ms(universal_time: i64) -> u64 {
    u64::try_from((universal_time - UNIX_EPOCH_TICKS) / TICKS_PER_MS).unwrap_or_default()
}

pub(crate) fn timeline(
    start: i64,
    end: i64,
    position: i64,
    updated: i64,
    now: u64,
    playing: bool,
) -> (Option<u64>, Option<u64>) {
    let length = end - start;
    if length <= 0 {
        return (None, None);
    }
    let duration = u64::try_from(length / TICKS_PER_MS).unwrap_or_default();
    let at = u64::try_from((position - start).max(0) / TICKS_PER_MS).unwrap_or_default();
    let moved = if playing && updated > 0 { now.saturating_sub(unix_ms(updated)) } else { 0 };
    (Some(at.saturating_add(moved).min(duration)), Some(duration))
}

fn playback(status: PlaybackStatus) -> Playback {
    match status {
        PlaybackStatus::Playing => Playback::Playing,
        PlaybackStatus::Paused => Playback::Paused,
        _ => Playback::Stopped,
    }
}

fn read(session: &MediaSession, current: Option<&str>, now: u64) -> windows::core::Result<Session> {
    let id = session.SourceAppUserModelId()?.to_string();
    let properties = session.TryGetMediaPropertiesAsync()?.get()?;
    let info = session.GetPlaybackInfo()?;
    let controls = info.Controls()?;
    let state = playback(info.PlaybackStatus()?);
    let line = session.GetTimelineProperties()?;
    let (position_ms, duration_ms) = timeline(
        line.StartTime()?.Duration,
        line.EndTime()?.Duration,
        line.Position()?.Duration,
        line.LastUpdatedTime()?.UniversalTime,
        now,
        state == Playback::Playing,
    );
    let abilities = Abilities {
        play: controls.IsPlayEnabled()?,
        pause: controls.IsPauseEnabled()?,
        next: controls.IsNextEnabled()?,
        previous: controls.IsPreviousEnabled()?,
        seek: controls.IsPlaybackPositionEnabled()? && duration_ms.is_some(),
        volume: false,
    };
    Ok(Session {
        current: current == Some(id.as_str()),
        id,
        title: properties.Title()?.to_string(),
        artist: properties.Artist()?.to_string(),
        album: properties.AlbumTitle()?.to_string(),
        playback: state,
        position_ms,
        duration_ms,
        abilities,
    })
}

fn thumbnail(session: &MediaSession) -> windows::core::Result<Option<String>> {
    let properties = session.TryGetMediaPropertiesAsync()?.get()?;
    let Ok(reference) = properties.Thumbnail() else { return Ok(None) };
    let stream = reference.OpenReadAsync()?.get()?;
    let size = u32::try_from(stream.Size()?).unwrap_or(u32::MAX);
    if size == 0 || size > MAX_ART_BYTES {
        return Ok(None);
    }
    let kind = stream.ContentType().map(|kind| kind.to_string()).unwrap_or_default();
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    let loaded = reader.LoadAsync(size)?.get()?;
    let mut bytes = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut bytes)?;
    let kind = if kind.starts_with("image/") { kind } else { DEFAULT_ART_TYPE.to_string() };
    Ok(Some(format!("data:{kind};base64,{}", STANDARD.encode(bytes))))
}

pub(crate) fn audio_keys(id: &str) -> Vec<String> {
    let (app, _) = app_of(id);
    let mut keys = vec![format!("\\{}.exe", app.to_lowercase())];
    match id.split_once('!') {
        Some((package, _)) => keys.push(package.split('_').next().unwrap_or(package).to_lowercase()),
        None => keys.push(format!("\\{}.exe", id.trim_end_matches(".exe").to_lowercase())),
    }
    keys
}

pub(crate) fn plays_through(keys: &[String], identifier: &str) -> bool {
    let identifier = identifier.to_lowercase();
    keys.iter().any(|key| identifier.contains(key.as_str()))
}

fn volumes(id: &str) -> windows::core::Result<Vec<ISimpleAudioVolume>> {
    let keys = audio_keys(id);
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
        let sessions = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)?.GetSessionEnumerator()?;
        let mut found = Vec::new();
        for index in 0..sessions.GetCount()? {
            let control = sessions.GetSession(index)?;
            let Ok(described) = control.cast::<IAudioSessionControl2>() else { continue };
            let Ok(name) = described.GetSessionInstanceIdentifier() else { continue };
            let identifier = name.to_string().unwrap_or_default();
            CoTaskMemFree(Some(name.0 as _));
            if plays_through(&keys, &identifier) {
                found.push(control.cast::<ISimpleAudioVolume>()?);
            }
        }
        Ok(found)
    }
}

unsafe extern "system" fn collect_title(window: HWND, titles: LPARAM) -> BOOL {
    let titles = unsafe { &mut *(titles.0 as *mut Vec<String>) };
    if unsafe { IsWindowVisible(window) }.as_bool() {
        let length = unsafe { GetWindowTextLengthW(window) };
        if length > 0 {
            let mut text = vec![0u16; usize::try_from(length).unwrap_or(0) + 1];
            let read = unsafe { GetWindowTextW(window, &mut text) };
            titles.push(String::from_utf16_lossy(&text[..usize::try_from(read).unwrap_or(0)]));
        }
    }
    BOOL::from(true)
}

impl Backend for System {
    fn sessions(&self) -> Result<Vec<Session>, String> {
        let _com = Com::enter();
        let manager = manager()?;
        let current = manager.GetCurrentSession().and_then(|session| session.SourceAppUserModelId()).ok();
        let current = current.map(|id| id.to_string());
        let now = now_ms();
        Ok(manager
            .GetSessions()
            .map_err(failed)?
            .into_iter()
            .filter_map(|session| read(&session, current.as_deref(), now).ok())
            .collect())
    }

    fn volume(&self, id: &str) -> Option<f32> {
        let _com = Com::enter();
        let first = volumes(id).ok()?.into_iter().next()?;
        unsafe { first.GetMasterVolume() }.ok()
    }

    fn art(&self, id: &str) -> Option<String> {
        let _com = Com::enter();
        let session = find(&manager().ok()?, id).ok()?;
        thumbnail(&session).ok().flatten()
    }

    fn control(&self, id: &str, control: Control) -> Result<(), String> {
        let _com = Com::enter();
        let session = find(&manager()?, id)?;
        let request = match control {
            Control::Play => session.TryPlayAsync(),
            Control::Pause => session.TryPauseAsync(),
            Control::Toggle => session.TryTogglePlayPauseAsync(),
            Control::Next => session.TrySkipNextAsync(),
            Control::Previous => session.TrySkipPreviousAsync(),
            Control::SeekTo(ms) => {
                let start =
                    session.GetTimelineProperties().and_then(|line| line.StartTime()).map_or(0, |at| at.Duration);
                let ticks = i64::try_from(ms).unwrap_or(i64::MAX / TICKS_PER_MS) * TICKS_PER_MS;
                session.TryChangePlaybackPositionAsync(start + ticks)
            }
        };
        let accepted = request.and_then(|request| request.get()).map_err(failed)?;
        if accepted { Ok(()) } else { Err(format!("{} did not accept the command", app_of(id).0)) }
    }

    fn set_volume(&self, id: &str, level: f32) -> Result<(), String> {
        let _com = Com::enter();
        let found = volumes(id).map_err(failed)?;
        if found.is_empty() {
            return Err(format!("{} is not playing sound right now", app_of(id).0));
        }
        for volume in found {
            unsafe { volume.SetMasterVolume(level.clamp(0.0, 1.0), std::ptr::null()) }.map_err(failed)?;
        }
        Ok(())
    }

    fn window_titles(&self) -> Vec<String> {
        let mut titles: Vec<String> = Vec::new();
        let _ = unsafe { EnumWindows(Some(collect_title), LPARAM(&raw mut titles as isize)) };
        titles
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECOND: i64 = 1000 * TICKS_PER_MS;

    #[test]
    fn windows_times_count_from_1601_in_tenths_of_a_microsecond() {
        assert_eq!(unix_ms(UNIX_EPOCH_TICKS), 0);
        assert_eq!(unix_ms(UNIX_EPOCH_TICKS + 1_760_000_000_000 * TICKS_PER_MS), 1_760_000_000_000);
        assert_eq!(unix_ms(0), 0, "a time before 1970 is not a moment of the track");
    }

    #[test]
    fn a_playing_track_moves_on_from_the_last_time_the_app_reported_it() {
        let updated = UNIX_EPOCH_TICKS + 1_000_000 * TICKS_PER_MS;
        assert_eq!(timeline(0, 241 * SECOND, 100 * SECOND, updated, 1_002_000, true), (Some(102_000), Some(241_000)));
        assert_eq!(timeline(0, 241 * SECOND, 100 * SECOND, updated, 1_002_000, false), (Some(100_000), Some(241_000)));
        assert_eq!(
            timeline(0, 241 * SECOND, 240 * SECOND, updated, 1_900_000, true).0,
            Some(241_000),
            "never past the end"
        );
        assert_eq!(timeline(5 * SECOND, 65 * SECOND, 15 * SECOND, 0, 9, true), (Some(10_000), Some(60_000)));
        assert_eq!(timeline(0, 0, 0, updated, 1, true), (None, None), "a live stream has no timeline");
    }

    #[test]
    fn the_volume_of_a_source_is_the_volume_of_its_process() {
        let chrome = r"{0.0.0.00000000}.{a1}|\Device\HarddiskVolume3\Program Files\Google\Chrome\Application\chrome.exe%b{00000000-0000-0000-0000-000000000000}";
        let spotify_store = r"{0.0.0.00000000}.{a1}|\Device\HarddiskVolume3\Program Files\WindowsApps\SpotifyAB.SpotifyMusic_1.250.0_x64__zpdnekdrzrea0\Spotify.exe%b{0}";
        let spotify = r"{0.0.0.00000000}.{a1}|\Device\HarddiskVolume3\Users\x\AppData\Roaming\Spotify\Spotify.exe%b{0}";
        let firefox = r"{0.0.0.00000000}.{a1}|\Device\HarddiskVolume3\Program Files\Mozilla Firefox\firefox.exe%b{0}";
        assert!(plays_through(&audio_keys("Chrome"), chrome));
        assert!(!plays_through(&audio_keys("Chrome"), spotify));
        assert!(plays_through(&audio_keys("Spotify.exe"), spotify));
        assert!(plays_through(&audio_keys("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), spotify_store));
        assert!(plays_through(&audio_keys("308046B0AF4A39CB"), firefox), "Firefox's hashed id still finds firefox.exe");
        assert!(!plays_through(&audio_keys("MSEdge"), chrome));
        assert!(!plays_through(&audio_keys("Spotify.exe"), r"\Device\HarddiskVolume3\Tools\NotSpotify.exe"));
    }
}
