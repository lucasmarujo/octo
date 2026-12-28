use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use orkai::config::Config;
use orkai::paths::Home;
use orkai::transcribe::{DEFAULT_MODEL, DEFAULT_WHISPER_MODEL, Engine};
use orkai::util::lock;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::island;
use crate::link::Link;
use crate::settings::{self, Settings};

pub const AVAILABLE: bool = true;

const EVENT: &str = "transcribe";
const METER_EVENT: &str = "transcribe-meter";
const METER_LEASE: Duration = Duration::from_secs(4);
const METER_WATCH: Duration = Duration::from_millis(500);
const SIDECAR: &str = include_str!("transcribe_sidecar.py");
const MAX_DOWNLOAD_BYTES: u64 = 256 * 1024 * 1024;
const MAX_HISTORY: usize = 200;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Loading,
    Ready,
    Listening,
    Transcribing,
    #[default]
    Stopped,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TranscribeStatus {
    pub available: bool,
    pub installed: bool,
    pub running: bool,
    pub phase: Phase,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    note: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Mic {
    index: u32,
    name: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    at: u64,
    text: String,
}

#[derive(Default)]
pub struct Transcribe {
    running: Mutex<Option<Running>>,
    phase: Mutex<Phase>,
    meter: Mutex<Option<Meter>>,
}

struct Meter {
    child: Child,
    _stdin: ChildStdin,
    device: String,
    lease: Instant,
}

impl Drop for Meter {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct Running {
    child: Child,
    stdin: ChildStdin,
    args: Vec<String>,
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.stdin.write_all(b"quit\n");
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn dir(home: &Home) -> PathBuf {
    home.root().join("transcribe")
}

fn python_exe(home: &Home) -> PathBuf {
    let python = dir(home).join("python");
    if cfg!(windows) { python.join("python.exe") } else { python.join("bin").join("python3") }
}

fn sidecar_file(home: &Home) -> PathBuf {
    dir(home).join("sidecar.py")
}

fn models_dir(home: &Home) -> PathBuf {
    dir(home).join("models")
}

fn history_file(home: &Home) -> PathBuf {
    dir(home).join("history.jsonl")
}

fn log_file(home: &Home) -> PathBuf {
    dir(home).join("sidecar.log")
}

fn marker(home: &Home, engine: Engine) -> PathBuf {
    dir(home).join(format!("installed-{}.txt", engine.label()))
}

fn installed(home: &Home, engine: Engine) -> bool {
    python_exe(home).exists() && marker(home, engine).exists()
}

fn standalone_python() -> Result<(&'static str, &'static str), String> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => Ok((
            "https://github.com/astral-sh/python-build-standalone/releases/download/20261201/cpython-3.12.16%2B20261201-x86_64-pc-windows-msvc-install_only.tar.gz",
            "67d952ecde2c1e0b8d1ccc2912944e44399a7b6d67e5d23184d63c8ae6e8f4fa",
        )),
        ("macos", "aarch64") => Ok((
            "https://github.com/astral-sh/python-build-standalone/releases/download/20261201/cpython-3.12.16%2B20261201-aarch64-apple-darwin-install_only.tar.gz",
            "0e261d16dc690890b864c7e4895dd353b2b90d53177822ad3c16c5949e1417c2",
        )),
        ("macos", "x86_64") => Ok((
            "https://github.com/astral-sh/python-build-standalone/releases/download/20261201/cpython-3.12.16%2B20261201-x86_64-apple-darwin-install_only.tar.gz",
            "5f511089f588c511ed3c26bbbc1de5047dcbead229d2a715160f4dd159c0180e",
        )),
        ("linux", "x86_64") => Ok((
            "https://github.com/astral-sh/python-build-standalone/releases/download/20261201/cpython-3.12.16%2B20261201-x86_64-unknown-linux-gnu-install_only.tar.gz",
            "ed82eead6b80ced86c75b6c7ecaa204e2dc4cb5b780eea0475f68414595afe55",
        )),
        (os, arch) => Err(format!("Octo does not bundle a Python for {os} {arch} yet.")),
    }
}

fn pip_packages(engine: Engine) -> Vec<&'static str> {
    let mut packages = vec!["sounddevice", "numpy", "pynput"];
    match engine {
        Engine::CohereTranscribe => packages.extend(["transcribe-cpp==0.6.0", "huggingface_hub"]),
        Engine::FasterWhisper => packages.push("faster-whisper"),
        Engine::WhisperCpp => packages.push("pywhispercpp"),
    }
    packages
}

#[cfg(windows)]
fn hide(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide(_command: &mut Command) {}

fn hidden(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut command = Command::new(program);
    hide(&mut command);
    command
}

fn report(channel: &Channel<Progress>, note: impl Into<String>) {
    let _ = channel.send(Progress { note: note.into() });
}

fn download_python(home: &Home, channel: &Channel<Progress>) -> Result<(), String> {
    if python_exe(home).exists() {
        return Ok(());
    }
    let (url, sha256) = standalone_python()?;
    report(channel, "Downloading Python…");
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(600)))
        .https_only(true)
        .user_agent(format!("orkai/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let mut response = agent.get(url).call().map_err(|err| format!("{url}: {err}"))?;
    let bytes = response
        .body_mut()
        .with_config()
        .limit(MAX_DOWNLOAD_BYTES)
        .read_to_vec()
        .map_err(|err| format!("{url}: {err}"))?;
    if !orkai::update::sha256_hex(&bytes).eq_ignore_ascii_case(sha256) {
        return Err("the downloaded Python did not match its checksum".to_string());
    }
    let base = dir(home);
    std::fs::create_dir_all(&base).map_err(|err| err.to_string())?;
    let tarball = base.join("python.tar.gz");
    std::fs::write(&tarball, &bytes).map_err(|err| err.to_string())?;
    report(channel, "Unpacking Python…");
    let status = hidden("tar")
        .arg("-xzf")
        .arg(&tarball)
        .arg("-C")
        .arg(&base)
        .status()
        .map_err(|err| format!("could not run tar: {err}"))?;
    let _ = std::fs::remove_file(&tarball);
    if !status.success() {
        return Err("could not unpack Python".to_string());
    }
    if !python_exe(home).exists() {
        return Err("the Python package did not contain the expected files".to_string());
    }
    Ok(())
}

fn pip_install(home: &Home, engine: Engine, channel: &Channel<Progress>) -> Result<(), String> {
    report(channel, "Installing the transcription engine…");
    let mut command = hidden(python_exe(home));
    command
        .arg("-m")
        .arg("pip")
        .arg("install")
        .arg("--disable-pip-version-check")
        .arg("--no-input")
        .args(pip_packages(engine))
        .env("PIP_DISABLE_PIP_VERSION_CHECK", "1")
        .env("HF_HOME", models_dir(home));
    let status = command.status().map_err(|err| format!("could not run pip: {err}"))?;
    if !status.success() {
        return Err("could not install the transcription engine".to_string());
    }
    Ok(())
}

fn install(home: &Home, engine: Engine, channel: &Channel<Progress>) -> Result<(), String> {
    std::fs::create_dir_all(dir(home)).map_err(|err| err.to_string())?;
    download_python(home, channel)?;
    pip_install(home, engine, channel)?;
    std::fs::write(sidecar_file(home), SIDECAR).map_err(|err| err.to_string())?;
    std::fs::write(marker(home, engine), engine.label()).map_err(|err| err.to_string())?;
    report(channel, "Ready.");
    Ok(())
}

fn args_of(config: &Config) -> Vec<String> {
    vec![
        "--engine".into(),
        config.transcribe_engine.label().into(),
        "--model".into(),
        config.transcribe_engine.model_or_default(&config.transcribe_model).into(),
        "--compute".into(),
        config.transcribe_compute.label().into(),
        "--language".into(),
        config.transcribe_language.clone(),
        "--device".into(),
        config.transcribe_mic.clone().unwrap_or_default(),
        "--shortcut".into(),
        config.transcribe_shortcut.clone(),
    ]
}

fn append_history(home: &Home, text: &str) {
    if text.trim().is_empty() {
        return;
    }
    let entry = Entry { at: orkai::util::now_ms(), text: text.to_string() };
    if let Ok(line) = serde_json::to_string(&entry)
        && let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(history_file(home))
    {
        let _ = writeln!(file, "{line}");
    }
}

fn read_history(home: &Home) -> Vec<Entry> {
    let Ok(text) = std::fs::read_to_string(history_file(home)) else { return Vec::new() };
    let mut entries: Vec<Entry> = text.lines().filter_map(|line| serde_json::from_str::<Entry>(line).ok()).collect();
    entries.reverse();
    entries.truncate(MAX_HISTORY);
    entries
}

fn phase_of(message: &serde_json::Value) -> Option<Phase> {
    message.get("status").and_then(|status| Phase::deserialize(status).ok())
}

fn spawn(app: &AppHandle, home: &Home, config: &Config) -> Result<Running, String> {
    let args = args_of(config);
    std::fs::write(sidecar_file(home), SIDECAR)
        .map_err(|err| format!("could not write the transcription script: {err}"))?;
    let mut command = hidden(python_exe(home));
    let errors = std::fs::File::create(log_file(home)).map(Stdio::from).unwrap_or_else(|_| Stdio::null());
    command
        .arg(sidecar_file(home))
        .args(&args)
        .env("HF_HOME", models_dir(home))
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(errors);
    let mut child = command.spawn().map_err(|err| format!("could not start transcription: {err}"))?;
    let stdin = child.stdin.take().ok_or_else(|| "transcription has no input".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "transcription has no output".to_string())?;
    let app = app.clone();
    let home = home.clone();
    thread::Builder::new()
        .name("orkai-desktop-transcribe".into())
        .spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(message) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
                if let Some(text) = message.get("text").and_then(|value| value.as_str()) {
                    append_history(&home, text);
                }
                if let Some(phase) = phase_of(&message) {
                    *lock(&app.state::<Transcribe>().phase) = phase;
                }
                let _ = app.emit(EVENT, &message);
            }
            *lock(&app.state::<Transcribe>().phase) = Phase::Stopped;
            let _ = app.emit(EVENT, serde_json::json!({ "status": Phase::Stopped }));
        })
        .map_err(|err| err.to_string())?;
    Ok(Running { child, stdin, args })
}

fn spawn_meter(app: &AppHandle, home: &Home, device: &str) -> Result<Meter, String> {
    let mut child = hidden(python_exe(home))
        .arg(sidecar_file(home))
        .arg("--meter")
        .arg("--device")
        .arg(device)
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|err| format!("could not listen to the microphone: {err}"))?;
    let stdin = child.stdin.take().ok_or_else(|| "the microphone meter has no input".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "the microphone meter has no output".to_string())?;
    let app = app.clone();
    thread::Builder::new()
        .name("orkai-desktop-transcribe-meter".into())
        .spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(message) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
                let _ = app.emit(METER_EVENT, &message);
            }
        })
        .map_err(|err| err.to_string())?;
    Ok(Meter { child, _stdin: stdin, device: device.to_string(), lease: Instant::now() })
}

fn watch_meter(app: AppHandle) {
    let state = app.state::<Transcribe>();
    loop {
        thread::sleep(METER_WATCH);
        let mut meter = lock(&state.meter);
        if meter.as_ref().is_none_or(|meter| meter.lease.elapsed() >= METER_LEASE) {
            *meter = None;
            return;
        }
    }
}

// Never run on the thread that handles a command: a synchronous command runs
// on the main thread, and building the pill window or spawning the process
// there blocks the whole UI. Do the work on a thread of our own, the way the
// island does, so turning transcription on or off never freezes Octo.
pub fn apply(app: &AppHandle) {
    let app = app.clone();
    let _ = thread::Builder::new().name("orkai-desktop-transcribe-apply".into()).spawn(move || apply_now(&app));
}

fn apply_now(app: &AppHandle) {
    let link = app.state::<Link>();
    let hub = link.hub();
    let config = hub.launcher().config().clone();
    let home = hub.store().home().clone();
    let wanted = config.transcribe_enabled && installed(&home, config.transcribe_engine);
    crate::dictate::show(app, wanted && config.transcribe_pill && !island::SUPPORTED);
    let state = app.state::<Transcribe>();
    let mut running = lock(&state.running);
    if !wanted {
        *running = None;
        return;
    }
    if running.as_ref().is_some_and(|session| session.args == args_of(&config)) {
        return;
    }
    *running = None;
    match spawn(app, &home, &config) {
        Ok(session) => *running = Some(session),
        Err(err) => {
            let _ = app.emit(EVENT, serde_json::json!({ "error": err }));
        }
    }
}

fn upgraded(config: &Config, has_island: bool, any_installed: bool) -> Option<Config> {
    let mut next = config.clone();
    if has_island && config.transcribe_pill {
        next.island |= config.transcribe_enabled;
        next.transcribe_pill = false;
    }
    let untouched = config.transcribe_engine == Engine::FasterWhisper
        && config.transcribe_model == DEFAULT_WHISPER_MODEL
        && !config.transcribe_enabled;
    if untouched && !any_installed {
        next.transcribe_engine = Engine::default();
        next.transcribe_model = DEFAULT_MODEL.to_string();
    }
    (next != *config).then_some(next)
}

pub fn upgrade_settings(app: &AppHandle) {
    let link = app.state::<Link>();
    let home = link.hub().store().home().clone();
    let any_installed = Engine::ALL.into_iter().any(|engine| installed(&home, engine));
    let config = link.hub().launcher().config().clone();
    if let Some(next) = upgraded(&config, island::SUPPORTED, any_installed)
        && let Err(err) = settings::save(link.hub(), next)
    {
        eprintln!("octo: could not upgrade the transcription settings: {err}");
    }
}

pub fn on_launch(app: &AppHandle) {
    apply(app);
}

fn send_command(app: &AppHandle, command: &str) -> Result<(), String> {
    let state = app.state::<Transcribe>();
    let mut running = lock(&state.running);
    let session = running.as_mut().ok_or_else(|| "transcription is not running".to_string())?;
    session.stdin.write_all(format!("{command}\n").as_bytes()).map_err(|err| err.to_string())
}

#[tauri::command]
pub fn transcribe_status(app: AppHandle, link: State<'_, Link>) -> TranscribeStatus {
    let home = link.hub().store().home().clone();
    let engine = link.hub().launcher().config().transcribe_engine;
    let state = app.state::<Transcribe>();
    let running = lock(&state.running).is_some();
    let phase = *lock(&state.phase);
    TranscribeStatus { available: AVAILABLE, installed: installed(&home, engine), running, phase }
}

#[tauri::command(async)]
pub fn transcribe_install(link: State<'_, Link>, channel: Channel<Progress>) -> Result<(), String> {
    let home = link.hub().store().home().clone();
    let engine = link.hub().launcher().config().transcribe_engine;
    install(&home, engine, &channel)
}

#[tauri::command(async)]
pub fn transcribe_mics(link: State<'_, Link>) -> Result<Vec<Mic>, String> {
    let home = link.hub().store().home().clone();
    if !python_exe(&home).exists() {
        return Ok(Vec::new());
    }
    std::fs::write(sidecar_file(&home), SIDECAR).map_err(|err| err.to_string())?;
    let output = hidden(python_exe(&home))
        .arg(sidecar_file(&home))
        .arg("--list-mics")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .map_err(|err| err.to_string())?;
    if !output.status.success() {
        return Err("could not read the microphones".to_string());
    }
    let text = String::from_utf8_lossy(&output.stdout);
    for line in text.lines() {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(line)
            && let Some(mics) = value.get("mics")
            && let Ok(list) = serde_json::from_value::<Vec<Mic>>(mics.clone())
        {
            return Ok(list);
        }
    }
    Ok(Vec::new())
}

#[tauri::command]
pub fn transcribe_set_enabled(app: AppHandle, link: State<'_, Link>, on: bool) -> Result<Settings, String> {
    let config = Config { transcribe_enabled: on, ..link.hub().launcher().config().clone() };
    let settings = settings::save(link.hub(), config)?;
    apply(&app);
    Ok(settings)
}

#[tauri::command]
pub fn transcribe_command(app: AppHandle, action: String) -> Result<(), String> {
    if known_command(&action) { send_command(&app, &action) } else { Err("unknown transcription command".to_string()) }
}

fn known_command(action: &str) -> bool {
    matches!(action, "start" | "stop" | "cancel" | "pause" | "resume")
}

// Settings calls this every second or two while the microphone row is on
// screen. The meter is its own short-lived process, and it stops on its own
// once the calls stop, so leaving Settings never leaves a microphone open.
#[tauri::command(async)]
pub fn transcribe_meter(app: AppHandle, link: State<'_, Link>, device: Option<String>) -> Result<(), String> {
    let home = link.hub().store().home().clone();
    if !python_exe(&home).exists() {
        return Ok(());
    }
    let device = device.unwrap_or_default();
    let state = app.state::<Transcribe>();
    let mut meter = lock(&state.meter);
    if let Some(current) = meter.as_mut()
        && current.device == device
    {
        current.lease = Instant::now();
        return Ok(());
    }
    let watch = meter.is_none();
    *meter = None;
    std::fs::write(sidecar_file(&home), SIDECAR).map_err(|err| err.to_string())?;
    *meter = Some(spawn_meter(&app, &home, &device)?);
    drop(meter);
    if watch {
        let app = app.clone();
        thread::Builder::new()
            .name("orkai-desktop-transcribe-meter-watch".into())
            .spawn(move || watch_meter(app))
            .map_err(|err| err.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn transcribe_history(link: State<'_, Link>) -> Vec<Entry> {
    read_history(&link.hub().store().home().clone())
}

#[tauri::command]
pub fn transcribe_clear_history(link: State<'_, Link>) -> Result<(), String> {
    let path = history_file(&link.hub().store().home().clone());
    match std::fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(err.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use orkai::transcribe::{Compute, DEFAULT_SHORTCUT};

    use super::*;

    #[test]
    fn the_pip_packages_follow_the_engine_and_always_bring_audio_and_typing() {
        let faster = pip_packages(Engine::FasterWhisper);
        assert!(faster.contains(&"faster-whisper"));
        assert!(faster.contains(&"sounddevice") && faster.contains(&"pynput") && faster.contains(&"numpy"));
        assert!(!faster.contains(&"pywhispercpp"));
        let cohere = pip_packages(Engine::CohereTranscribe);
        assert!(cohere.contains(&"transcribe-cpp==0.6.0") && cohere.contains(&"huggingface_hub"));
        assert!(cohere.contains(&"sounddevice") && !cohere.contains(&"faster-whisper"));
        let cpp = pip_packages(Engine::WhisperCpp);
        assert!(cpp.contains(&"pywhispercpp"));
        assert!(!cpp.contains(&"faster-whisper"));
    }

    #[test]
    fn the_sidecar_arguments_carry_every_choice_from_the_config() {
        let config = Config {
            transcribe_engine: Engine::WhisperCpp,
            transcribe_model: "small".into(),
            transcribe_compute: Compute::Cpu,
            transcribe_language: "pt".into(),
            transcribe_mic: Some("USB Mic".into()),
            transcribe_shortcut: DEFAULT_SHORTCUT.into(),
            ..Config::default()
        };
        let args = args_of(&config);
        let value_of = |flag: &str| args.windows(2).find(|pair| pair[0] == flag).map(|pair| pair[1].clone());
        assert_eq!(value_of("--engine").as_deref(), Some("whisper-cpp"));
        assert_eq!(value_of("--model").as_deref(), Some("small"));
        assert_eq!(value_of("--compute").as_deref(), Some("cpu"));
        assert_eq!(value_of("--language").as_deref(), Some("pt"));
        assert_eq!(value_of("--device").as_deref(), Some("USB Mic"));
        assert_eq!(value_of("--shortcut").as_deref(), Some(DEFAULT_SHORTCUT));
    }

    #[test]
    fn an_engine_changed_on_its_own_starts_with_a_model_it_has() {
        let config = Config {
            transcribe_engine: Engine::CohereTranscribe,
            transcribe_model: DEFAULT_WHISPER_MODEL.into(),
            ..Config::default()
        };
        let args = args_of(&config);
        let model = args.windows(2).find(|pair| pair[0] == "--model").map(|pair| pair[1].clone());
        assert_eq!(model.as_deref(), Some(DEFAULT_MODEL));
    }

    #[test]
    fn whoever_had_the_pill_gets_the_island_once_and_keeps_the_engine_in_use() {
        let old = Config {
            transcribe_enabled: true,
            transcribe_pill: true,
            transcribe_engine: Engine::FasterWhisper,
            transcribe_model: DEFAULT_WHISPER_MODEL.into(),
            island: false,
            ..Config::default()
        };
        let next = upgraded(&old, true, true).unwrap();
        assert!(next.island && !next.transcribe_pill);
        assert_eq!(next.transcribe_engine, Engine::FasterWhisper, "an engine in use is never switched");
        assert_eq!(upgraded(&next, true, true), None, "it happens once");
        assert_eq!(upgraded(&Config { island: false, ..next }, true, true), None, "an island turned off stays off");
        assert_eq!(upgraded(&old, false, true), None, "with no island the pill stays");
        let off = upgraded(&Config { transcribe_enabled: false, ..old }, true, true).unwrap();
        assert!(!off.island, "with dictation off the island does not appear");
    }

    #[test]
    fn whoever_never_installed_an_engine_moves_to_the_default_one() {
        let old = Config {
            transcribe_engine: Engine::FasterWhisper,
            transcribe_model: DEFAULT_WHISPER_MODEL.into(),
            ..Config::default()
        };
        let next = upgraded(&old, true, false).unwrap();
        assert_eq!((next.transcribe_engine, next.transcribe_model.as_str()), (Engine::CohereTranscribe, DEFAULT_MODEL));
        assert_eq!(upgraded(&old, true, true), None);
        assert_eq!(upgraded(&Config { transcribe_model: "medium".into(), ..old }, true, false), None, "a choice stays");
        assert_eq!(upgraded(&Config::default(), true, false), None);
    }

    #[test]
    fn the_phase_follows_the_status_lines_of_the_sidecar_and_ignores_the_rest() {
        let phase = |line: &str| phase_of(&serde_json::from_str(line).unwrap());
        assert_eq!(phase(r#"{"status":"loading"}"#), Some(Phase::Loading));
        assert_eq!(phase(r#"{"status":"listening","latched":true}"#), Some(Phase::Listening));
        assert_eq!(phase(r#"{"status":"dreaming"}"#), None);
        assert_eq!(phase(r#"{"level":0.4}"#), None);
        assert_eq!(serde_json::to_value(Phase::Stopped).unwrap(), "stopped");
    }

    #[test]
    fn a_missing_microphone_becomes_an_empty_device_so_the_sidecar_uses_the_default() {
        let config = Config { transcribe_mic: None, transcribe_model: DEFAULT_MODEL.into(), ..Config::default() };
        let args = args_of(&config);
        let device = args.windows(2).find(|pair| pair[0] == "--device").map(|pair| pair[1].clone());
        assert_eq!(device, Some(String::new()));
    }

    #[test]
    fn the_history_round_trips_newest_first_and_skips_blank_text() {
        let base =
            std::env::temp_dir().join(format!("octo-transcribe-{}-{}", std::process::id(), orkai::util::now_ms()));
        let home = Home::at(&base);
        std::fs::create_dir_all(dir(&home)).unwrap();
        append_history(&home, "first");
        append_history(&home, "   ");
        append_history(&home, "second");
        let entries = read_history(&home);
        let texts: Vec<&str> = entries.iter().map(|entry| entry.text.as_str()).collect();
        assert_eq!(texts, vec!["second", "first"], "newest first, blank skipped");
        std::fs::remove_dir_all(&base).ok();
    }

    const GESTURE_CHECK: &str = r#"
import importlib.util, sys
spec = importlib.util.spec_from_file_location("sidecar", sys.argv[1])
sidecar = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sidecar)

class Clock:
    now = 0.0
    def __call__(self):
        return self.now

class Timer:
    made = []
    def __init__(self, delay, fire):
        self.delay = delay
        self.fire = fire
        Timer.made.append(self)
    def start(self):
        pass
    def cancel(self):
        pass

def timer_of(delay):
    return [made for made in Timer.made if made.delay == delay][-1]

def run(steps, delayed=False):
    sent, clock = [], Clock()
    Timer.made = []
    gesture = sidecar.Gesture(sent.append, clock=clock, timer=Timer, delayed=delayed)
    for step in steps:
        if step == "lapse":
            timer_of(sidecar.Gesture.DOUBLE).fire()
        elif step == "arm":
            timer_of(sidecar.Gesture.ARM).fire()
        elif isinstance(step, float):
            clock.now += step
        else:
            getattr(gesture, step)()
    return sent

assert run(["press", 1.0, "release"]) == ["start", "stop"], "a hold dictates only while held"
assert run(["press", 0.1, "release", 0.1, "press", 0.1, "release", 9.0]) == ["start", "latch"], "a double tap latches"
latched_then_tap = ["press", 0.1, "release", 0.1, "press", 0.1, "release", 9.0, "press", 0.1, "release"]
assert run(latched_then_tap) == ["start", "latch", "stop"], "the next tap ends a latch"
assert run(["press", 0.1, "release", "lapse"]) == ["start", "stop"], "a lone tap ends like a short hold"
assert run(["press", 0.2, "cancel", 0.2, "release"]) == ["start", "cancel"], "another key during a one-key shortcut drops the recording"
assert run(["press", "cancel", "release", 1.0, "press", 1.0, "release"]) == ["start", "cancel", "start", "stop"], "the shortcut works again after a cancel"
assert run(["press", 0.1, "release", 0.1, "press", "cancel", "release", 1.0]) == ["start", "latch", "cancel"], "a cancel also ends a latch"
assert run(["press", 0.1, "release", "lapse"]) == ["start", "stop"], "an immediate gesture is not delayed"
assert run(["press", "cancel", "arm", "release"], delayed=True) == [], "another key first: the mic never starts"
assert run(["press", "cancel", "release", 1.0, "press", "arm", 1.0, "release"], delayed=True) == ["start", "stop"], "and the key works again"
assert run(["press", 0.05, "release", "lapse"], delayed=True) == [], "a lone tap never starts the mic"
assert run(["press", "arm", 1.0, "release"], delayed=True) == ["start", "stop"], "a hold starts after the delay and stops on release"
assert run(["press", "arm", 0.1, "release", "lapse"], delayed=True) == ["start", "stop"], "a short hold ends like a tap"
assert run(["press", "arm", "cancel", 0.2, "release"], delayed=True) == ["start", "cancel"], "another key after the start drops the recording"
assert run(["press", 0.05, "release", 0.1, "press", 0.05, "release", 9.0], delayed=True) == ["start", "latch"], "a double tap latches and starts then"
assert run(["press", 0.05, "release", 0.1, "press", "arm", 0.1, "release", 9.0], delayed=True) == ["start", "latch"], "a start already sent is not sent again"
latched = ["press", 0.05, "release", 0.1, "press", 0.05, "release", 9.0]
assert run(latched + ["press", 0.05, "release"], delayed=True) == ["start", "latch", "stop"], "the next tap ends a latch"
assert run(["press", 0.05, "release", 0.1, "press", "cancel", "release", 1.0], delayed=True) == ["start", "latch", "cancel"], "a cancel also ends a latch"
assert run(["press", 0.1, "release", 0.1, "press", 0.1, "release", "reset", "press", 1.0, "release"]) == ["start", "latch", "start", "stop"], "after the pill or Esc ended a latch, the next press starts again"
assert run(["press", 0.1, "release", "reset", "lapse"]) == ["start"], "a reset tap never stops on its own later"
assert sidecar.is_single_modifier("<shift>") and sidecar.is_single_modifier("ctrl_l") and sidecar.is_single_modifier("<cmd>")
assert not sidecar.is_single_modifier("<f9>") and not sidecar.is_single_modifier("<ctrl>+<shift>")
assert not sidecar.is_single_modifier("<ctrl>+d") and not sidecar.is_single_modifier("d") and not sidecar.is_single_modifier("")
assert sidecar.normalize_shortcut("<f9>") == "<f9>", "one function key is a whole shortcut"
assert sidecar.normalize_shortcut("<ctrl>") == "<ctrl>", "one modifier is a whole shortcut"
assert sidecar.languages_of("pt, en") == ["pt", "en"]
assert sidecar.languages_of("") == []
assert sidecar.normalize_shortcut("<ctrl>+<shift>+space") == "<ctrl>+<shift>+<space>", "an old saved shortcut still parses"
assert sidecar.normalize_shortcut("<ctrl>+<space>") == "<ctrl>+<space>"
assert sidecar.normalize_shortcut("<ctrl>+d") == "<ctrl>+d"
assert not sidecar.heard(None), "no recording is never transcribed"
assert sidecar.loudness(0.0) == 0.0 and sidecar.loudness(10.0) == 1.0
print("ok")
"#;

    const SESSION_CHECK: &str = r#"
import importlib.util, sys, threading, types
spec = importlib.util.spec_from_file_location("sidecar", sys.argv[1])
sidecar = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sidecar)

emitted = []
sidecar.emit = lambda **message: emitted.append(message)
sidecar.heard = lambda audio: bool(audio)

class Recorder:
    def __init__(self):
        self.discarded = 0
    def start(self):
        pass
    def stop(self, discard=False):
        if discard:
            self.discarded += 1
            return None
        return [0.5]
    def level(self):
        return 0.0

class Engine:
    def __init__(self):
        self.calls = 0
        self.during = None
    def transcribe(self, audio, languages):
        self.calls += 1
        if self.during:
            self.during()
        return "hello"

class Paster:
    def __init__(self):
        self.typed = []
    def paste(self, text):
        self.typed.append(text)

def session():
    emitted.clear()
    made = sidecar.Session(Engine(), Recorder(), [])
    made._paster = Paster()
    made._meter = lambda: None
    return made

sent = session()
sent.start()
assert emitted[-1] == {"status": "listening", "latched": False}, emitted
assert sent.active.is_set()
sent.latch()
assert emitted[-1] == {"status": "listening", "latched": True}, "a double tap shows the lock"
sent.stop()
assert sent._paster.typed == ["hello"], "send stops listening and pastes at once"
assert {"text": "hello"} in emitted and emitted[-1] == {"status": "ready"}
assert not sent.active.is_set()

dropped = session()
dropped.start()
assert dropped.abort(), "cancel while listening"
assert emitted[-1] == {"status": "ready"}, "the pill turns back into the dot at once"
dropped.cancel()
assert dropped._recorder.discarded == 1 and dropped._engine.calls == 0, "the audio is thrown away"
assert dropped._paster.typed == [] and not any("text" in message for message in emitted), "nothing is typed"
assert not dropped.active.is_set()
assert not dropped.abort(), "nothing to cancel once it is over"

late = session()
late.start()
late._engine.during = late.abort
late.stop()
assert late._paster.typed == [], "a cancel while transcribing types nothing"
assert not any("text" in message for message in emitted), "and reports no text"
assert emitted[-1] == {"status": "ready"}

raced = session()
raced.start()
raced.abort()
raced.stop()
assert raced._engine.calls == 0 and raced._paster.typed == [], "send then cancel before the worker ran: nothing"
assert {"status": "transcribing"} not in emitted, "the pill does not flash Transcribing after a cancel"

again = session()
again.start()
again.abort()
again.cancel()
again.start()
again.stop()
assert again._paster.typed == ["hello"], "the next dictation after a cancel types again"

keyboard = types.ModuleType("pynput.keyboard")
class Key:
    esc = "<esc>"
    a = "a"
class HotKey:
    @staticmethod
    def parse(spec):
        return spec.split("+")
class Listener:
    def __init__(self, on_press, on_release):
        self.on_press, self.on_release = on_press, on_release
        self.daemon = False
    def canonical(self, key):
        return key
    def start(self):
        pass
keyboard.Key, keyboard.HotKey, keyboard.Listener = Key, HotKey, Listener
pynput = types.ModuleType("pynput")
pynput.keyboard = keyboard
sys.modules["pynput"], sys.modules["pynput.keyboard"] = pynput, keyboard

class Gesture:
    def __init__(self):
        self.calls = []
    def press(self):
        self.calls.append("press")
    def release(self):
        self.calls.append("release")
    def cancel(self):
        self.calls.append("cancel")

escapes = []
active, paused = threading.Event(), threading.Event()
gesture = Gesture()
shortcut = sidecar.Shortcut("<f9>", gesture, paused, active, lambda: escapes.append(1))
shortcut.start()
shortcut._listener.on_press(Key.esc)
assert escapes == [], "Esc does nothing while dictation is idle"
active.set()
shortcut._listener.on_press(Key.a)
assert escapes == [], "other keys never cancel"
shortcut._listener.on_press(Key.esc)
assert escapes == [1], "Esc cancels while dictation is under way"
paused.set()
shortcut._listener.on_press(Key.esc)
assert escapes == [1], "a paused shortcut ignores Esc too"
paused.clear()
shortcut._listener.on_press("<f9>")
shortcut._listener.on_press(Key.esc)
assert gesture.calls == ["press", "cancel"] and escapes == [1], "Esc while holding a one-key shortcut is the usual other-key cancel"
pasting = threading.Event()
chord = Gesture()
own = sidecar.Shortcut("<ctrl>", chord, threading.Event(), threading.Event(), None, pasting)
own.start()
pasting.set()
own._listener.on_press("<ctrl>")
assert chord.calls == [], "the ctrl of Octo's own paste chord never starts a dictation"
pasting.clear()
own._listener.on_release("<ctrl>")
own._listener.on_press("<ctrl>")
assert chord.calls == ["press"]
print("ok")
"#;

    const PASTE_CHECK: &str = r#"
import importlib.util, subprocess, sys, threading
spec = importlib.util.spec_from_file_location("sidecar", sys.argv[1])
sidecar = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sidecar)
sidecar.log = lambda *parts: None

class Clipboard:
    def __init__(self, text):
        self.text = text
        self.version = 0
        self.writes = []
        self.broken = False
    def read(self):
        return self.text
    def write(self, text):
        if self.broken:
            raise OSError("busy")
        self.text = text
        self.version += 1
        self.writes.append(text)
        return self.version
    def unchanged(self, mark):
        return self.version == mark

class Keys:
    def __init__(self, busy, clipboard=None):
        self.busy = busy
        self.clipboard = clipboard
        self.chords = []
        self.typed = []
    def paste(self):
        assert self.busy.is_set(), "the shortcut is deaf while Octo presses the chord"
        self.chords.append(self.clipboard.text if self.clipboard else None)
    def type(self, text):
        self.typed.append(text)

busy = threading.Event()
clipboard = Clipboard("what I copied")
keys = Keys(busy, clipboard)
sidecar.Paster(clipboard, keys, busy, sleep=lambda _: None).paste("Olá, é 'isso' aí? ção")
assert keys.chords == ["Olá, é 'isso' aí? ção"], "one paste chord drops the whole dictation, accents and quotes intact"
assert keys.typed == [], "nothing is typed key by key"
assert clipboard.text == "what I copied", "the copied text comes back"
assert not busy.is_set()

copied_meanwhile = Clipboard("old")
def copy_meanwhile(_):
    copied_meanwhile.write("copied during the paste")
sidecar.Paster(copied_meanwhile, Keys(busy, copied_meanwhile), busy, sleep=copy_meanwhile).paste("dictated")
assert copied_meanwhile.text == "copied during the paste", "what the person copied meanwhile is never overwritten"

empty = Clipboard(None)
sidecar.Paster(empty, Keys(busy, empty), busy, sleep=lambda _: None).paste("dictated")
assert empty.writes == ["dictated"], "with no text to put back the dictation stays on the clipboard"

broken = Clipboard("old")
broken.broken = True
fallback = Keys(busy)
sidecar.Paster(broken, fallback, busy, sleep=lambda _: None).paste("dictated")
assert fallback.typed == ["dictated"] and fallback.chords == [], "a clipboard in use falls back to typing"

plain = Keys(busy)
sidecar.Paster(None, plain, busy, sleep=lambda _: None).paste("dictated")
assert plain.typed == ["dictated"], "with no clipboard at all it types"
assert not busy.is_set()

assert sidecar.system_clipboard("linux", lambda name: None, {}) is None
wayland = sidecar.system_clipboard("linux", lambda name: "/usr/bin/" + name, {"WAYLAND_DISPLAY": "wayland-0"})
assert wayland._copy == ["wl-copy"]
x11 = sidecar.system_clipboard("linux", lambda name: "/usr/bin/" + name if name == "xclip" else None, {})
assert x11._copy == ["xclip", "-selection", "clipboard"]
assert sidecar.system_clipboard("darwin")._paste == ["pbpaste"]
print("ok")
"#;

    const COHERE_CHECK: &str = r#"
import importlib.util, sys, types
spec = importlib.util.spec_from_file_location("sidecar", sys.argv[1])
sidecar = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sidecar)
sidecar.log = lambda *parts: None

class TranscribeError(RuntimeError):
    pass
class OutputTruncated(TranscribeError):
    partial_result = None

class Device:
    def __init__(self, kind):
        self.device_type = kind

runs, fail = [], set()
class Session:
    def __init__(self, place):
        self.place = place
    def run(self, audio, language, transcript_style):
        runs.append((self.place, language, transcript_style))
        if self.place in fail:
            raise TranscribeError("lost")
        return types.SimpleNamespace(text=" hello ")
class Model:
    capabilities = types.SimpleNamespace(languages=("en", "pt"))
    def __init__(self, path, backend=None, device=None):
        assert path == "/models/nano.gguf"
        self.place = backend or device.device_type
        self.closed = False
    def session(self):
        return Session(self.place)
    def close(self):
        self.closed = True

cards = []
cpp = types.ModuleType("transcribe_cpp")
cpp.Model, cpp.TranscribeError, cpp.OutputTruncated = Model, TranscribeError, OutputTruncated
cpp.backends = lambda: cards
hub = types.ModuleType("huggingface_hub")
asked = []
def download(repo, name, revision):
    asked.append((repo, name, revision))
    return "/models/nano.gguf"
hub.hf_hub_download = download
sys.modules["transcribe_cpp"], sys.modules["huggingface_hub"] = cpp, hub
sidecar.CohereTranscribe._warm_up = lambda self: self._run([0.0] * 400, None)

NAME = "cohere-transcribe-2.0-nano"
def engine(compute, *kinds):
    cards[:] = [Device(kind) for kind in kinds]
    runs.clear()
    return sidecar.build_engine("cohere-transcribe", NAME, compute)

speech = [0.1] * 16000
made = engine("auto", "cpu", "igpu", "gpu")
assert runs == [("gpu", None, "clean")], "the dedicated card is proved before Octo says ready"
assert len(asked[-1][2]) == 40, "the model file is pinned to one revision"
assert made.transcribe(speech, ["pt"]) == "hello" and runs[-1] == ("gpu", "pt", "clean")
made.transcribe(speech, ["pt", "en"])
assert runs[-1][1] is None, "two languages are detected"
made.transcribe(speech, ["ru"])
assert runs[-1][1] is None, "a language the model does not know is never forced"
count = len(runs)
assert made.transcribe([0.1] * 100, ["pt"]) == "" and len(runs) == count, "a blip is not sent to the model"
fail.add("gpu")
assert made.transcribe(speech, ["pt"]) == "hello" and runs[-1][0] == "cpu", "a card lost midway falls back"

assert engine("auto", "gpu", "cpu").transcribe(speech, []) == "hello" and runs[-1][0] == "cpu"
try:
    engine("gpu", "gpu")
    raise SystemExit("a chosen card that fails must say so")
except TranscribeError:
    pass
fail.clear()
assert engine("auto", "igpu", "cpu")._on_card, "a built-in card is used when it is the only one"
assert not engine("cpu", "gpu")._on_card and runs == [], "the processor needs no warm-up"
assert not engine("auto", "cpu")._on_card
try:
    engine("gpu", "cpu")
    raise SystemExit("no card must say so")
except RuntimeError as error:
    assert "graphics card" in str(error)
print("ok")
"#;

    fn system_python() -> Option<&'static str> {
        let candidates: &[&'static str] = if cfg!(windows) { &["python", "py"] } else { &["python3", "python"] };
        candidates
            .iter()
            .copied()
            .find(|program| Command::new(program).arg("--version").output().is_ok_and(|output| output.status.success()))
    }

    fn check_sidecar(name: &str, script: &str) {
        let Some(python) = system_python() else {
            eprintln!("no Python on this machine; the sidecar {name} is not checked here");
            return;
        };
        let base = std::env::temp_dir().join(format!("octo-{name}-{}-{}", std::process::id(), orkai::util::now_ms()));
        std::fs::create_dir_all(&base).unwrap();
        let sidecar = base.join("sidecar.py");
        let check = base.join("check.py");
        std::fs::write(&sidecar, SIDECAR).unwrap();
        std::fs::write(&check, script).unwrap();
        let output = Command::new(python).arg(&check).arg(&sidecar).output().unwrap();
        std::fs::remove_dir_all(&base).ok();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), "ok");
    }

    #[test]
    fn cohere_uses_the_best_card_falls_back_to_the_processor_and_never_forces_an_unknown_language() {
        check_sidecar("cohere", COHERE_CHECK);
    }

    #[test]
    fn the_shortcut_holds_to_dictate_and_a_double_tap_latches_until_the_next_tap() {
        check_sidecar("gesture", GESTURE_CHECK);
    }

    #[test]
    fn the_pill_cancels_without_typing_sends_at_once_and_esc_cancels_only_while_dictating() {
        check_sidecar("session", SESSION_CHECK);
    }

    #[test]
    fn a_dictation_is_pasted_whole_and_the_clipboard_gets_its_text_back() {
        check_sidecar("paste", PASTE_CHECK);
    }

    #[test]
    fn the_pill_can_cancel_send_and_drive_the_sidecar_but_nothing_else() {
        for action in ["start", "stop", "cancel", "pause", "resume"] {
            assert!(known_command(action), "{action}");
        }
        for action in ["quit", "toggle", "", "cancel\nquit"] {
            assert!(!known_command(action), "{action}");
        }
    }

    #[test]
    fn a_platform_without_a_bundled_python_is_reported_rather_than_guessed() {
        if standalone_python().is_err() {
            assert!(standalone_python().unwrap_err().contains("does not bundle"));
        }
    }
}
