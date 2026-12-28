#![cfg(windows)]

use std::path::PathBuf;
use std::process::{Child, Command};
use std::time::{Duration, Instant};

use orkai::config::Config;
use orkai::fsutil;
use orkai::paths::{HOME_ENV, Home};
use orkai::util::now_ms;

const WM_CLOSE: u32 = 0x0010;
const TITLE: &str = "Octo";
const TIMEOUT: Duration = Duration::from_secs(60);
const CLOSES_WITHIN: Duration = Duration::from_secs(15);
const POLL: Duration = Duration::from_millis(100);

#[repr(C)]
#[derive(Default)]
struct Rect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

struct Search {
    process: u32,
    windows: Vec<(isize, i32)>,
}

#[link(name = "user32")]
unsafe extern "system" {
    fn EnumWindows(visit: extern "system" fn(isize, isize) -> i32, search: isize) -> i32;
    fn GetWindowThreadProcessId(window: isize, process: *mut u32) -> u32;
    fn IsWindowVisible(window: isize) -> i32;
    fn GetWindowTextW(window: isize, text: *mut u16, size: i32) -> i32;
    fn GetWindowRect(window: isize, rect: *mut Rect) -> i32;
    fn PostMessageW(window: isize, message: u32, wparam: usize, lparam: isize) -> i32;
}

extern "system" fn visit(window: isize, search: isize) -> i32 {
    let search = unsafe { &mut *(search as *mut Search) };
    let (mut process, mut rect, mut text) = (0, Rect::default(), [0u16; 16]);
    unsafe {
        GetWindowThreadProcessId(window, &mut process);
        if process != search.process || IsWindowVisible(window) == 0 {
            return 1;
        }
        let length = GetWindowTextW(window, text.as_mut_ptr(), 16);
        GetWindowRect(window, &mut rect);
        if String::from_utf16_lossy(&text[..usize::try_from(length).unwrap_or(0)]) == TITLE {
            search.windows.push((window, rect.right - rect.left));
        }
    }
    1
}

struct Octo {
    child: Child,
    dir: PathBuf,
}

impl Octo {
    fn windows(&self) -> Vec<(isize, i32)> {
        let mut search = Search { process: self.child.id(), windows: Vec::new() };
        unsafe { EnumWindows(visit, &raw mut search as isize) };
        search.windows
    }

    fn main_beside_the_island(&self) -> isize {
        let deadline = Instant::now() + TIMEOUT;
        while Instant::now() < deadline {
            let windows = self.windows();
            if windows.len() == 2 {
                return windows.into_iter().max_by_key(|(_, width)| *width).unwrap().0;
            }
            std::thread::sleep(POLL);
        }
        panic!("the main window and the island never showed up together: {:?}", self.windows());
    }
}

impl Drop for Octo {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn octo_with_dictation_on_the_island() -> Octo {
    let dir = std::env::temp_dir().join(format!("octo-close-{}-{}", std::process::id(), now_ms()));
    let home = Home::at(dir.join("home"));
    home.ensure().unwrap();
    let config = Config { transcribe_enabled: true, transcribe_pill: true, island: false, ..Config::default() };
    fsutil::write_json_atomic(&home.config_file(), &config).unwrap();
    let transcribe = home.root().join("transcribe");
    std::fs::create_dir_all(transcribe.join("python")).unwrap();
    std::fs::copy(r"C:\Windows\System32\where.exe", transcribe.join("python").join("python.exe")).unwrap();
    std::fs::write(transcribe.join(format!("installed-{}.txt", config.transcribe_engine.label())), "test").unwrap();
    let child = Command::new(env!("CARGO_BIN_EXE_octo"))
        .env(HOME_ENV, home.root())
        .env("WEBVIEW2_USER_DATA_FOLDER", dir.join("webview"))
        .spawn()
        .unwrap();
    Octo { child, dir }
}

#[test]
#[ignore = "opens the real window of the app"]
fn closing_the_window_ends_octo_even_with_dictation_on_the_island() {
    let mut octo = octo_with_dictation_on_the_island();
    let main = octo.main_beside_the_island();
    assert_ne!(unsafe { PostMessageW(main, WM_CLOSE, 0, 0) }, 0);
    let deadline = Instant::now() + CLOSES_WITHIN;
    while Instant::now() < deadline {
        if let Some(status) = octo.child.try_wait().unwrap() {
            assert!(status.success(), "{status}");
            return;
        }
        std::thread::sleep(POLL);
    }
    panic!("Octo is still running without its window: {:?}", octo.windows());
}
