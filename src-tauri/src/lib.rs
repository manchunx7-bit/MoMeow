//! 摸喵 MoMeow 桌面端外壳
//!
//! Rust 端只做"操作系统层"的事情，所有宠物逻辑都在前端：
//!   · 透明 / 置顶 / 无边框窗口（见 tauri.conf.json）
//!   · 全局光标位置 + 按键"次数"轮询（隐私：从不读取、上报按了哪个键）
//!   · 查询显示器工作区（让宠物站在任务栏上、在多块屏幕间串门）
//!   · 感知前台窗口的位置（让宠物跳上窗口顶部）
//!   · 系统托盘菜单
//!   · 自动更新（见 updater.rs）

#[cfg(windows)]
mod capture_windows;
mod desktop;
#[cfg(windows)]
mod dpi_windows;
#[cfg(windows)]
mod legacy;
#[cfg(windows)]
mod memory_windows;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod perch_events;
mod agent_hooks;
mod chat_pet;
mod pet_vision;
mod updater;

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, Ordering};
use std::sync::{Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use device_query::{DeviceQuery, DeviceState, Keycode};
use serde::Serialize;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};
#[cfg(not(target_os = "macos"))]
use tauri::PhysicalSize;
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

const MAIN: &str = "main";
const OVERLAY: &str = "overlay";

static MAIN_SCALE_BITS: AtomicU64 = AtomicU64::new(f64::to_bits(1.0));
/// Windows 上猫咪窗口的比例已固定（见 dpi_windows.rs），之后 MAIN_SCALE 不再跟着显示器变。
static STAGE_PINNED: AtomicBool = AtomicBool::new(false);
static PET_CENTER_X: AtomicI32 = AtomicI32::new(0);
static PET_CENTER_Y: AtomicI32 = AtomicI32::new(0);
static USER_HIDDEN: AtomicBool = AtomicBool::new(false);
static FULLSCREEN_HIDDEN: AtomicBool = AtomicBool::new(false);

pub(crate) fn main_scale() -> f64 {
    f64::from_bits(MAIN_SCALE_BITS.load(Ordering::Relaxed))
}

fn set_main_scale(scale: f64) {
    if scale.is_finite() && scale > 0.0 {
        MAIN_SCALE_BITS.store(scale.to_bits(), Ordering::Relaxed);
    }
}

fn update_pet_center(pos: PhysicalPosition<i32>) {
    let scale = main_scale();
    PET_CENTER_X.store(pos.x + (PET_X * scale).round() as i32, Ordering::Relaxed);
    PET_CENTER_Y.store(pos.y + (GROUND_Y * scale).round() as i32, Ordering::Relaxed);
}

/// 激光笔模式是否开启（开启时 Esc 才会被当作"退出激光笔"上报）
static LASER: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone)]
struct GlobalInput {
    /// 是否有键鼠活动。Windows 的最后输入时间也能感知滚轮和按住键产生的重复输入。
    active: bool,
    /// 物理像素屏幕坐标
    x: i32,
    y: i32,
    /// 按键时可用的文本插入光标，物理屏幕坐标。
    caret: Option<desktop::CaretPoint>,
    /// 本次轮询新按下的键数量（不含 Shift / Ctrl / Alt 等修饰键）。只有数量，没有键值
    keys: u32,
    enter: u32,
    back: u32,
    space: u32,
    /// text from the active keyboard layout.
    text: String,
    down: bool,
}

#[derive(Serialize)]
struct Rect {
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    /// 这块显示器自己的缩放比例
    scale: f64,
}

/// 将显示器工作区转换为前端主窗口坐标系（macOS 统一按主窗口缩放倍率归一化，适配多屏/Retina）。
fn monitor_work_area(m: &tauri::Monitor) -> Rect {
    let wa = m.work_area();
    #[cfg(target_os = "macos")]
    {
        let ratio = main_scale() / m.scale_factor();
        return Rect {
            x: (wa.position.x as f64 * ratio).round() as i32,
            y: (wa.position.y as f64 * ratio).round() as i32,
            w: (wa.size.width as f64 * ratio).round().max(0.0) as u32,
            h: (wa.size.height as f64 * ratio).round().max(0.0) as u32,
            scale: m.scale_factor(),
        };
    }
    #[cfg(not(target_os = "macos"))]
    Rect {
        x: wa.position.x,
        y: wa.position.y,
        w: wa.size.width,
        h: wa.size.height,
        scale: m.scale_factor(),
    }
}

/// 猫咪窗口固定使用的比例（物理像素 / 前端坐标）；没有固定时返回 None，前端照旧跟随窗口所在显示器。
#[tauri::command]
fn stage_scale() -> Option<f64> {
    STAGE_PINNED.load(Ordering::Relaxed).then(main_scale)
}

/// 返回包含该点（物理像素）的显示器工作区，即去掉任务栏后的区域
#[tauri::command]
fn work_area_at(app: AppHandle, x: f64, y: f64) -> Result<Rect, String> {
    #[cfg(target_os = "macos")]
    let (px, py) = {
        let s = main_scale();
        (x / s, y / s)
    };
    #[cfg(not(target_os = "macos"))]
    let (px, py) = (x, y);
    let monitor = app
        .monitor_from_point(px, py)
        .map_err(|e| e.to_string())?
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or_else(|| "找不到显示器".to_string())?;
    Ok(monitor_work_area(&monitor))
}

/// 所有显示器的工作区（物理像素）
#[tauri::command]
fn monitors(app: AppHandle) -> Result<Vec<Rect>, String> {
    let list = app.available_monitors().map_err(|e| e.to_string())?;
    Ok(list.iter().map(monitor_work_area).collect())
}

/// 换窗或离开时更换订阅，即使两次采样之间离开又跳回同一个 HWND 也能重新落脚。
#[derive(Clone, Copy, Default, PartialEq, Eq)]
struct PerchTarget { hwnd: Option<i64>, generation: u64 }

struct DesktopWatch {
    target: PerchTarget,
    visible: bool,
    refresh: bool,
}

static DESKTOP_WATCH: Mutex<DesktopWatch> = Mutex::new(DesktopWatch {
    target: PerchTarget { hwnd: None, generation: 0 },
    visible: true,
    refresh: false,
});
static DESKTOP_CHANGED: Condvar = Condvar::new();

/// 叫醒窗口观察线程：它可能睡在条件变量上，Windows 上也可能睡在消息循环里。
fn wake_desktop_watch() {
    DESKTOP_CHANGED.notify_all();
    #[cfg(windows)]
    perch_events::wake();
}

fn desktop_visibility_changed(visible: bool) {
    let mut watch = DESKTOP_WATCH.lock().unwrap();
    watch.visible = visible;
    watch.refresh = true;
    wake_desktop_watch();
}

fn next_desktop_request(observed: PerchTarget) -> (PerchTarget, bool, bool) {
    let watch = DESKTOP_WATCH.lock().unwrap();
    // 隐藏时也必须先处理一次目标变更，以便卸掉前一个窗口的 WinEvent 钩子。
    let mut watch = DESKTOP_CHANGED
        .wait_while(watch, |w| !w.visible && w.target.hwnd.is_none() && observed == w.target)
        .unwrap();
    (watch.target, watch.visible, std::mem::take(&mut watch.refresh))
}

#[cfg(test)]
mod desktop_watch_tests {
    use super::*;
    use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};

    fn request_after(observed: PerchTarget) -> Receiver<(PerchTarget, bool, bool)> {
        let (tx, rx) = channel();
        thread::spawn(move || tx.send(next_desktop_request(observed)).unwrap());
        rx
    }

    #[test]
    fn hidden_ground_waits_for_visibility_or_a_new_perch() {
        desktop_visibility_changed(false);
        let ground = DESKTOP_WATCH.lock().unwrap().target;
        let first = request_after(ground);
        refresh_desktop();
        assert!(matches!(
            first.recv_timeout(Duration::from_millis(300)),
            Err(RecvTimeoutError::Timeout)
        ));

        set_perch_target(Some(42));
        let (attached, visible, refresh) = first.recv_timeout(Duration::from_secs(2)).unwrap();
        assert_eq!(attached.hwnd, Some(42));
        assert!(!visible && refresh);

        set_perch_target(None);
        let (detached, visible, _) = request_after(attached)
            .recv_timeout(Duration::from_secs(2))
            .unwrap();
        assert!(detached.hwnd.is_none() && !visible);

        let resumed = request_after(detached);
        desktop_visibility_changed(true);
        let (_, visible, refresh) = resumed.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(visible && refresh);
    }
}

#[tauri::command]
fn set_perch_target(hwnd: Option<i64>) {
    let mut watch = DESKTOP_WATCH.lock().unwrap();
    if watch.target.hwnd != hwnd {
        watch.target.hwnd = hwnd;
        watch.target.generation = watch.target.generation.wrapping_add(1);
    }
    watch.refresh = true;
    wake_desktop_watch();
}

#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
struct DesktopWindows {
    /// 前台窗口（可以跳上去的候选）
    fg: Option<desktop::WinInfo>,
    /// 正站着的窗口；被关闭 / 最小化 / 隐藏时为 None
    perch: Option<desktop::WinInfo>,
    /// 即使窗口刚关闭，接收方仍能辨认这是哪一次观察结果。
    perch_target: Option<i64>,
}

// 前端挂好监听后索取一次快照，即使启动后一直没有切过窗口也能找到落脚点。
#[tauri::command]
fn refresh_desktop() {
    DESKTOP_WATCH.lock().unwrap().refresh = true;
    wake_desktop_watch();
}

/// 系统多久没有键鼠输入了；拿不到时按“有人在用”处理（返回零）。
#[derive(Default)]
struct InputIdle {
    #[cfg(not(target_os = "macos"))]
    last: Option<(u32, Instant)>,
}

impl InputIdle {
    #[cfg(target_os = "macos")]
    fn get(&mut self, _now: Instant) -> Duration {
        Duration::from_secs_f64(macos::seconds_since_last_input().max(0.0))
    }

    #[cfg(not(target_os = "macos"))]
    fn get(&mut self, now: Instant) -> Duration {
        let Some(tick) = last_input_tick() else { return Duration::ZERO };
        match self.last {
            Some((t, since)) if t == tick => now.duration_since(since),
            _ => {
                self.last = Some((tick, now));
                Duration::ZERO
            }
        }
    }
}

/// 键鼠轮询在持续空闲时的间隔：约 1 秒内 16ms，之后 33ms，空闲十来秒后 100ms。一有输入立刻回到 16ms。
fn quiet_poll(idle_polls: u32) -> Duration {
    Duration::from_millis(match idle_polls {
        0..=60 => 16,
        61..=360 => 33,
        _ => 100,
    })
}

/// 拖动时以 8ms 间隔读窗沿，停止后回到普通扫描。静止时的心跳也重发失效状态。
/// 键鼠空闲几秒后前台窗口基本不会再变，扫描放慢；脚下窗口被关、隐藏、最小化，以及前台切换（Windows）由系统事件即时唤醒。
fn spawn_window_poller(app: AppHandle) {
    thread::spawn(move || {
        const SCAN: Duration = Duration::from_millis(33);
        const DRAG_SCAN: Duration = Duration::from_millis(8);
        const HEARTBEAT: Duration = Duration::from_millis(250);
        const IDLE_AFTER: Duration = Duration::from_secs(3);
        const IDLE_SCAN: Duration = Duration::from_millis(250);
        const IDLE_PERCH_SCAN: Duration = Duration::from_millis(100);
        /// 前台刚切换时新窗口可能还没摆好，这段时间内不放慢扫描。
        #[cfg(windows)]
        const SETTLE: Duration = Duration::from_millis(500);
        let mut input_idle = InputIdle::default();
        let mut last_fg: Option<desktop::WinInfo> = None;
        let mut last_sent: Option<DesktopWindows> = None;
        let mut target = PerchTarget::default();
        let mut lost = false;
        #[cfg(windows)]
        let mut events = perch_events::PerchEvents::default();
        #[cfg(windows)]
        let mut caption = desktop::CaptionCache::default();
        let mut next_foreground = Instant::now();
        let mut fast_until = next_foreground;
        let mut last_emit = next_foreground;
        #[cfg(windows)]
        let mut settle_until = next_foreground;
        loop {
            let (requested, visible, refresh) = next_desktop_request(target);
            let now = Instant::now();
            if requested != target {
                target = requested;
                lost = false;
                #[cfg(windows)]
                events.observe(target.hwnd);
            }
            #[cfg(windows)]
            events.follow_foreground(visible || target.hwnd.is_some());
            if !visible && target.hwnd.is_none() {
                continue;
            }
            #[cfg(windows)]
            let switched = events.take_foreground_changed();
            #[cfg(not(windows))]
            let switched = false;
            #[cfg(windows)]
            if switched { settle_until = now + SETTLE; }
            let sampled_foreground = now >= next_foreground || refresh || switched;
            if sampled_foreground {
                // 前台是自己（刚点了猫）时复核上一次的前台窗口。
                last_fg = match desktop::foreground_window() {
                    Ok(fg) => fg,
                    Err(()) => last_fg.and_then(|w| desktop::window_info(w.hwnd)),
                };
                next_foreground = now + SCAN;
            }
            #[cfg(windows)]
            { lost |= events.lost(); }
            let perch = target.hwnd.filter(|_| !lost)
                .and_then(|hwnd| {
                    // 只复用本次扫描的边框。两次前台扫描之间，拖窗仍按 8ms 读取实时位置。
                    last_fg.filter(|w| sampled_foreground && w.hwnd == hwnd)
                        .or_else(|| desktop::window_info(hwnd))
                })
                .filter(|w| !w.maximized);
            // 任一渠道看见窗沿消失便锁存，直到换订阅；迟来的矩形或丢掉的一次消息不会复活它。
            lost |= target.hwnd.is_some() && perch.is_none();
            let fg = match last_fg {
                Some(w) if Some(w.hwnd) == target.hwnd => perch,
                other => other,
            };
            #[cfg(windows)]
            let fg = fg.map(|w| caption.locate(w, now));
            let previous = last_sent.as_ref().and_then(|s| s.perch);
            if perch.is_some() && perch != previous { fast_until = now + Duration::from_millis(160); }
            let msg = DesktopWindows { fg, perch, perch_target: target.hwnd };
            let heartbeat = target.hwnd.is_some() && now.duration_since(last_emit) >= HEARTBEAT;
            if (refresh || heartbeat || last_sent.as_ref() != Some(&msg))
                && app.emit_to(MAIN, "desktop-windows", &msg).is_ok()
            {
                last_sent = Some(msg);
                last_emit = now;
            }
            #[cfg(windows)]
            let settling = now < settle_until;
            #[cfg(not(windows))]
            let settling = false;
            let period = if perch.is_some() && now < fast_until {
                DRAG_SCAN
            } else if !settling && input_idle.get(now) >= IDLE_AFTER {
                if target.hwnd.is_some() { IDLE_PERCH_SCAN } else { IDLE_SCAN }
            } else {
                SCAN
            };
            // 条件变量等待时收不到系统事件，所以 Windows 上一律睡在消息循环里。
            #[cfg(windows)]
            events.wait(period);
            #[cfg(not(windows))]
            {
                let watch = DESKTOP_WATCH.lock().unwrap();
                drop(DESKTOP_CHANGED.wait_timeout_while(watch, period, |w| !w.refresh).unwrap());
            }
        }
    });
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// 显示 / 隐藏窗口时连同里面的 WebView2 一起切换。只隐藏外层窗口的话，网页仍以为自己可见，
/// 动画帧和定时器会在后台照常空转；设为不可见后浏览器会暂停出帧并节流定时器。
fn set_shown(w: &tauri::WebviewWindow, visible: bool) -> tauri::Result<()> {
    let webview: &tauri::Webview = w.as_ref();
    if visible {
        w.show()?;
        webview.show()?;
    } else {
        webview.hide()?;
        w.hide()?;
    }
    #[cfg(windows)]
    memory_windows::set_low(webview, !visible || w.label() == MAIN);
    if w.label() == MAIN {
        desktop_visibility_changed(visible);
    }
    Ok(())
}

/// 前端显示 / 收起自己所在的窗口（桌宠、菜单）。
#[tauri::command]
fn set_window_shown(window: tauri::WebviewWindow, visible: bool) -> Result<(), String> {
    if window.label() == MAIN {
        USER_HIDDEN.store(!visible, Ordering::SeqCst);
        FULLSCREEN_HIDDEN.store(false, Ordering::SeqCst);
    }
    set_shown(&window, visible).map_err(|e| e.to_string())
}

fn set_capture_excluded(window: &tauri::WebviewWindow, enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        capture_windows::set_excluded(hwnd.0 as _, enabled)
    }
    #[cfg(target_os = "macos")]
    {
        window.set_content_protected(enabled).map_err(|e| e.to_string())
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (window, enabled);
        Err("当前系统不支持从截图中隐藏猫咪".into())
    }
}

#[tauri::command]
fn set_pet_capture_excluded(app: AppHandle, enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    if enabled && windows_version::OsVersion::current().build < 19041 {
        return Err("截图时隐藏猫咪需要 Windows 10 2004 或更高版本".into());
    }
    static EXCLUDED: Mutex<bool> = Mutex::new(false);
    let mut previous = EXCLUDED.lock().map_err(|e| e.to_string())?;
    let main = app.get_webview_window(MAIN).ok_or("找不到猫咪窗口")?;
    let overlay = app.get_webview_window(OVERLAY).ok_or("找不到猫咪特效窗口")?;
    set_capture_excluded(&overlay, enabled)?;
    if let Err(error) = set_capture_excluded(&main, enabled) {
        set_capture_excluded(&overlay, *previous)
            .map_err(|rollback| format!("{error}（还原猫咪特效窗口失败：{rollback}）"))?;
        return Err(error);
    }
    *previous = enabled;
    Ok(())
}

fn hide_pet_overlays(app: &AppHandle) {
    if LASER.swap(false, Ordering::Relaxed) {
        let _ = app.emit_to(MAIN, "hotkey", "escape");
    }
    for label in [OVERLAY, PANEL] {
        if let Some(w) = app.get_webview_window(label) {
            if w.is_visible().unwrap_or(false) {
                let _ = set_shown(&w, false);
            }
        }
    }
}

fn toggle_pet_from_tray(app: &AppHandle) {
    let Some(main) = app.get_webview_window(MAIN) else {
        return;
    };
    if main.is_visible().unwrap_or(false) {
        USER_HIDDEN.store(true, Ordering::SeqCst);
        FULLSCREEN_HIDDEN.store(false, Ordering::SeqCst);
        hide_pet_overlays(app);
        let _ = set_shown(&main, false);
    } else {
        USER_HIDDEN.store(false, Ordering::SeqCst);
        FULLSCREEN_HIDDEN.store(false, Ordering::SeqCst);
        let _ = set_shown(&main, true);
        let _ = main.set_always_on_top(true);
    }
}

/// 后台监测全屏视频或游戏：进入全屏自动收起并暂停渲染/音频，退出全屏后自动恢复（用户手动隐藏则保持隐藏）。
fn spawn_fullscreen_watcher(app: AppHandle) {
    thread::spawn(move || {
        let mut clear_ticks: u8 = 0;
        loop {
            thread::sleep(Duration::from_millis(350));
            if USER_HIDDEN.load(Ordering::SeqCst) {
                clear_ticks = 0;
                let watch = DESKTOP_WATCH.lock().unwrap();
                drop(DESKTOP_CHANGED
                    .wait_while(watch, |w| !w.visible && USER_HIDDEN.load(Ordering::SeqCst))
                    .unwrap());
                continue;
            }
            let fs = desktop::is_fullscreen_at(
                PET_CENTER_X.load(Ordering::Relaxed),
                PET_CENTER_Y.load(Ordering::Relaxed),
            );
            if fs {
                clear_ticks = 0;
                if !USER_HIDDEN.load(Ordering::SeqCst)
                    && !FULLSCREEN_HIDDEN.load(Ordering::SeqCst)
                {
                    if let Some(main) = app.get_webview_window(MAIN).filter(|w| w.is_visible().unwrap_or(false)) {
                        FULLSCREEN_HIDDEN.store(true, Ordering::SeqCst);
                        hide_pet_overlays(&app);
                        let _ = set_shown(&main, false);
                    }
                }
            } else if FULLSCREEN_HIDDEN.load(Ordering::SeqCst) {
                clear_ticks = clear_ticks.saturating_add(1);
                if clear_ticks >= 2
                    && FULLSCREEN_HIDDEN.swap(false, Ordering::SeqCst)
                    && !USER_HIDDEN.load(Ordering::SeqCst)
                {
                    if let Some(main) = app.get_webview_window(MAIN) {
                        let _ = set_shown(&main, true);
                        let _ = main.set_always_on_top(true);
                    }
                }
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn make_device_state() -> Option<DeviceState> {
    Some(DeviceState::new())
}

#[cfg(windows)]
fn last_input_tick() -> Option<u32> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    (unsafe { GetLastInputInfo(&mut info) } != 0).then_some(info.dwTime)
}

#[cfg(not(any(windows, target_os = "macos")))]
fn last_input_tick() -> Option<u32> {
    None
}

#[cfg(windows)]
fn cursor_pos() -> Option<(i32, i32)> {
    use windows_sys::Win32::Foundation::POINT;
    use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut p = POINT { x: 0, y: 0 };
    (unsafe { GetCursorPos(&mut p) } != 0).then_some((p.x, p.y))
}

#[cfg(not(any(windows, target_os = "macos")))]
fn cursor_pos() -> Option<(i32, i32)> {
    None
}

/// 光标离猫较远时，两次上报之间至少隔这么久（毫秒）：网页平静时本来就只画 30 帧，睡着时 15 帧，
/// 报得更勤也用不上，而每次上报都要经过主线程送进网页。
static CURSOR_INTERVAL_MS: AtomicU64 = AtomicU64::new(16);

/// 前端换了出帧节奏（帧/秒）时告诉这里，光标不必报得比画面还勤。
#[tauri::command]
fn set_cursor_rate(fps: f64) {
    if fps.is_finite() && fps > 0.0 {
        CURSOR_INTERVAL_MS.store(cursor_interval(fps), Ordering::Relaxed);
    }
}

/// 比一帧略短，保证每帧都有新位置；最慢约 15 次/秒，猫睁眼看过来时不会迟钝。
fn cursor_interval(fps: f64) -> u64 {
    (900.0 / fps).clamp(16.0, 60.0) as u64
}

/// 光标在猫的窗口附近：悬停、抚摸和点击穿透都要立刻反应，始终按 60Hz 上报。
/// 余量比前端判断“靠近”的范围（main.ts 的 NEAR）大一圈，快速移过来时提前切回来。
fn near_pet(x: i32, y: i32) -> bool {
    let scale = main_scale();
    let dx = f64::from(x - PET_CENTER_X.load(Ordering::Relaxed)) / scale;
    let dy = f64::from(y - PET_CENTER_Y.load(Ordering::Relaxed)) / scale;
    dx.abs() < 400.0 && dy.abs() < 520.0
}

#[cfg(test)]
mod cursor_rate_tests {
    use super::*;

    #[test]
    fn cursor_reports_keep_up_with_frames_without_outrunning_them() {
        assert_eq!(cursor_interval(60.0), 16);
        assert_eq!(cursor_interval(30.0), 30);
        assert_eq!(cursor_interval(15.0), 60);
        assert_eq!(cursor_interval(5.0), 60);
    }
}

/// 60Hz 轮询全局鼠标和键盘状态，只在有变化时通知前端；空闲时降频
#[cfg(not(target_os = "macos"))]
fn spawn_input_poller(app: AppHandle) {
    thread::spawn(move || {
        let Some(state) = make_device_state() else {
            return;
        };
        let mut last_input = last_input_tick();
        let mut prev_keys: HashSet<Keycode> = HashSet::new();
        let mut last: (i32, i32, bool) = (i32::MIN, i32::MIN, false);
        let mut idle_polls: u32 = 0;
        // 有活动但还没上报：等到间隔够了再一起报，不会丢。
        let mut owed = false;
        let mut reported = Instant::now();
        loop {
            // 键鼠都没动过（系统的最后输入时间没变、没有按住的键或鼠标键、光标也没被程序挪动）时，
            // 不必逐个查询 256 个按键。持续空闲后逐步放慢（见 quiet_poll），一有输入立刻恢复。
            let tick = last_input_tick();
            let position = cursor_pos();
            let quiet = tick.is_some() && tick == last_input && prev_keys.is_empty() && !last.2 && !owed
                && position == Some((last.0, last.1));
            if quiet {
                idle_polls = idle_polls.saturating_add(1);
                thread::sleep(quiet_poll(idle_polls));
                continue;
            }
            idle_polls = 0;
            #[cfg(windows)]
            let (x, y, down) = {
                use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
                let (x, y) = position.unwrap_or((0, 0));
                (x, y, unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON)) } < 0)
            };
            #[cfg(not(windows))]
            let (x, y, down) = {
                let mouse = state.get_mouse();
                (mouse.coords.0, mouse.coords.1, mouse.button_pressed.get(1).copied().unwrap_or(false))
            };
            let keys: HashSet<Keycode> = state.get_keys().into_iter().collect();
            let pressed: Vec<Keycode> = keys.difference(&prev_keys).copied().collect();

            // 快捷键：Ctrl+Alt+L 激光笔、Ctrl+Alt+F 扔小鱼干；激光笔开着时 Esc 退出
            let ctrl = keys.contains(&Keycode::LControl) || keys.contains(&Keycode::RControl);
            let alt = keys.contains(&Keycode::LAlt)
                || keys.contains(&Keycode::RAlt)
                || keys.contains(&Keycode::LOption)
                || keys.contains(&Keycode::ROption);
            let mut hotkey = false;
            for k in &pressed {
                let name = match k {
                    Keycode::L if ctrl && alt => Some("laser"),
                    Keycode::F if ctrl && alt => Some("feed"),
                    Keycode::Escape if LASER.load(Ordering::Relaxed) => Some("escape"),
                    _ => None,
                };
                if let Some(name) = name {
                    hotkey = true;
                    let _ = app.emit_to(MAIN, "hotkey", name);
                }
            }

            let count = |f: &dyn Fn(&Keycode) -> bool| pressed.iter().filter(|k| f(k)).count() as u32;
            let typed = if hotkey { 0 } else { count(&|k| !is_modifier(k)) };
            let enter = count(&|k| matches!(k, Keycode::Enter | Keycode::NumpadEnter));
            let back = count(&|k| matches!(k, Keycode::Backspace));
            let space = count(&|k| matches!(k, Keycode::Space));
            let active = tick.zip(last_input).is_some_and(|(now, prev)| now != prev)
                || !pressed.is_empty() || (last.0 != i32::MIN && (x, y, down) != last);
            last_input = tick;
            owed |= active || (x, y, down) != last;
            let urgent = !pressed.is_empty() || down || last.2 || LASER.load(Ordering::Relaxed) || near_pet(x, y);
            if owed && (urgent || reported.elapsed() >= Duration::from_millis(CURSOR_INTERVAL_MS.load(Ordering::Relaxed))) {
                // 第一份坐标只是初始位置，不算活动。
                let active = active || last.0 != i32::MIN;
                owed = false;
                reported = Instant::now();
                last = (x, y, down);
                // 猫的窗口总要；特效层只在激光笔模式下画红点时才用得到光标，其余时间不去唤醒它。
                let caret = if typed > 0 { desktop::foreground_caret() } else { None };
                let input = GlobalInput { active, x, y, caret, keys: typed, enter, back, space, text: if hotkey { String::new() } else { input_text(&app, &pressed, &keys) }, down };
                let _ = app.emit_to(MAIN, "global-input", &input);
                if LASER.load(Ordering::Relaxed) {
                    let _ = app.emit_to(OVERLAY, "global-input", &input);
                }
            }
            prev_keys = keys;
            thread::sleep(Duration::from_millis(16));
        }
    });
}

/// macOS 轮询：鼠标坐标与按键状态通过 CGEvent 读取，无需辅助功能权限即可点击/摸头/拖拽；
/// 键盘监听与全局快捷键在授予"辅助功能"权限后自动生效，未授权前也保持鼠标通道存活。
#[cfg(target_os = "macos")]
fn spawn_input_poller(app: AppHandle) {
    thread::spawn(move || {
        let mut state = DeviceState::checked_new();
        if state.is_none() {
            eprintln!("[deskpals] 未授予辅助功能权限，全局快捷键与打字陪伴暂不可用；鼠标交互仍可正常工作");
        }
        let mut last_ax_check = Instant::now();
        let mut prev_keys: HashSet<Keycode> = HashSet::new();
        let mut last: (i32, i32, bool) = (i32::MIN, i32::MIN, false);
        let mut idle_polls: u32 = 0;
        // 有活动但还没上报：等到间隔够了再一起报，不会丢。
        let mut owed = false;
        let mut reported = Instant::now();
        loop {
            if state.is_none() && last_ax_check.elapsed() >= Duration::from_secs(2) {
                last_ax_check = Instant::now();
                if macos::is_accessibility_trusted() {
                    state = DeviceState::checked_new();
                }
            }

            let (lx, ly) = macos::cursor_location();
            let scale = main_scale();
            let (x, y) = ((lx * scale).round() as i32, (ly * scale).round() as i32);
            let down = macos::left_button_down();
            let idle_secs = macos::seconds_since_last_input();
            let quiet = idle_secs > 0.25 && prev_keys.is_empty() && !down && !owed && (x, y, down) == last;
            if quiet {
                idle_polls = idle_polls.saturating_add(1);
                thread::sleep(quiet_poll(idle_polls));
                continue;
            }
            idle_polls = 0;

            let keys: HashSet<Keycode> = state
                .as_ref()
                .map(|s| s.get_keys().into_iter().collect())
                .unwrap_or_default();
            let pressed: Vec<Keycode> = keys.difference(&prev_keys).copied().collect();

            // macOS 快捷键：Control+Option+L 激光笔、Control+Option+F 扔小鱼干；激光笔开着时 Esc 退出
            let ctrl = keys.contains(&Keycode::LControl) || keys.contains(&Keycode::RControl);
            let alt = keys.contains(&Keycode::LAlt)
                || keys.contains(&Keycode::RAlt)
                || keys.contains(&Keycode::LOption)
                || keys.contains(&Keycode::ROption);
            let mut hotkey = false;
            for k in &pressed {
                let name = match k {
                    Keycode::L if ctrl && alt => Some("laser"),
                    Keycode::F if ctrl && alt => Some("feed"),
                    Keycode::Escape if LASER.load(Ordering::Relaxed) => Some("escape"),
                    _ => None,
                };
                if let Some(name) = name {
                    hotkey = true;
                    let _ = app.emit_to(MAIN, "hotkey", name);
                }
            }

            let count = |f: &dyn Fn(&Keycode) -> bool| pressed.iter().filter(|k| f(k)).count() as u32;
            let typed = if hotkey { 0 } else { count(&|k| !is_modifier(k)) };
            let enter = count(&|k| matches!(k, Keycode::Enter | Keycode::NumpadEnter));
            let back = count(&|k| matches!(k, Keycode::Backspace));
            let space = count(&|k| matches!(k, Keycode::Space));
            let active = idle_secs < 0.08
                || !pressed.is_empty()
                || (last.0 != i32::MIN && (x, y, down) != last);
            owed |= active || (x, y, down) != last;
            let urgent = !pressed.is_empty() || down || last.2 || LASER.load(Ordering::Relaxed) || near_pet(x, y);
            if owed && (urgent || reported.elapsed() >= Duration::from_millis(CURSOR_INTERVAL_MS.load(Ordering::Relaxed))) {
                // 第一份坐标只是初始位置，不算活动。
                let active = active || last.0 != i32::MIN;
                owed = false;
                reported = Instant::now();
                last = (x, y, down);
                let caret = if typed > 0 { desktop::foreground_caret() } else { None };
                let input = GlobalInput {
                    active,
                    x,
                    y,
                    caret,
                    keys: typed,
                    enter,
                    back,
                    space,
                    text: if hotkey { String::new() } else { input_text(&app, &pressed, &keys) },
                    down,
                };
                let _ = app.emit_to(MAIN, "global-input", &input);
                if LASER.load(Ordering::Relaxed) {
                    let _ = app.emit_to(OVERLAY, "global-input", &input);
                }
            }
            prev_keys = keys;
            thread::sleep(Duration::from_millis(16));
        }
    });
}

fn input_text(app: &AppHandle, pressed: &[Keycode], keys: &HashSet<Keycode>) -> String {
    // 编辑器包含 API Key；输入的字符不能出现在猫咪的打字气泡里。
    if pressed.is_empty() || (PANEL_EDITING.load(Ordering::Relaxed)
        && app.get_webview_window(PANEL).is_some_and(|panel| panel.is_focused().unwrap_or(true))) {
        return String::new();
    }
    let shift = keys.contains(&Keycode::LShift) || keys.contains(&Keycode::RShift);
    let caps = keys.contains(&Keycode::CapsLock);
    let mut text = String::new();
    for key in pressed {
        let ch = match key {
            Keycode::A => Some(if shift ^ caps { 'A' } else { 'a' }),
            Keycode::B => Some(if shift ^ caps { 'B' } else { 'b' }),
            Keycode::C => Some(if shift ^ caps { 'C' } else { 'c' }),
            Keycode::D => Some(if shift ^ caps { 'D' } else { 'd' }),
            Keycode::E => Some(if shift ^ caps { 'E' } else { 'e' }),
            Keycode::F => Some(if shift ^ caps { 'F' } else { 'f' }),
            Keycode::G => Some(if shift ^ caps { 'G' } else { 'g' }),
            Keycode::H => Some(if shift ^ caps { 'H' } else { 'h' }),
            Keycode::I => Some(if shift ^ caps { 'I' } else { 'i' }),
            Keycode::J => Some(if shift ^ caps { 'J' } else { 'j' }),
            Keycode::K => Some(if shift ^ caps { 'K' } else { 'k' }),
            Keycode::L => Some(if shift ^ caps { 'L' } else { 'l' }),
            Keycode::M => Some(if shift ^ caps { 'M' } else { 'm' }),
            Keycode::N => Some(if shift ^ caps { 'N' } else { 'n' }),
            Keycode::O => Some(if shift ^ caps { 'O' } else { 'o' }),
            Keycode::P => Some(if shift ^ caps { 'P' } else { 'p' }),
            Keycode::Q => Some(if shift ^ caps { 'Q' } else { 'q' }),
            Keycode::R => Some(if shift ^ caps { 'R' } else { 'r' }),
            Keycode::S => Some(if shift ^ caps { 'S' } else { 's' }),
            Keycode::T => Some(if shift ^ caps { 'T' } else { 't' }),
            Keycode::U => Some(if shift ^ caps { 'U' } else { 'u' }),
            Keycode::V => Some(if shift ^ caps { 'V' } else { 'v' }),
            Keycode::W => Some(if shift ^ caps { 'W' } else { 'w' }),
            Keycode::X => Some(if shift ^ caps { 'X' } else { 'x' }),
            Keycode::Y => Some(if shift ^ caps { 'Y' } else { 'y' }),
            Keycode::Z => Some(if shift ^ caps { 'Z' } else { 'z' }),
            Keycode::Key0 | Keycode::Numpad0 => Some(if shift { ')' } else { '0' }),
            Keycode::Key1 | Keycode::Numpad1 => Some(if shift { '!' } else { '1' }),
            Keycode::Key2 | Keycode::Numpad2 => Some(if shift { '@' } else { '2' }),
            Keycode::Key3 | Keycode::Numpad3 => Some(if shift { '#' } else { '3' }),
            Keycode::Key4 | Keycode::Numpad4 => Some(if shift { '$' } else { '4' }),
            Keycode::Key5 | Keycode::Numpad5 => Some(if shift { '%' } else { '5' }),
            Keycode::Key6 | Keycode::Numpad6 => Some(if shift { '^' } else { '6' }),
            Keycode::Key7 | Keycode::Numpad7 => Some(if shift { '&' } else { '7' }),
            Keycode::Key8 | Keycode::Numpad8 => Some(if shift { '*' } else { '8' }),
            Keycode::Key9 | Keycode::Numpad9 => Some(if shift { '(' } else { '9' }),
            Keycode::Space => Some(' '),
            Keycode::Minus => Some(if shift { '_' } else { '-' }),
            Keycode::Equal | Keycode::NumpadEquals => Some(if shift { '+' } else { '=' }),
            Keycode::LeftBracket => Some(if shift { '{' } else { '[' }),
            Keycode::RightBracket => Some(if shift { '}' } else { ']' }),
            Keycode::BackSlash => Some(if shift { '|' } else { '\\' }),
            Keycode::Semicolon => Some(if shift { ':' } else { ';' }),
            Keycode::Apostrophe => Some(if shift { '"' } else { '\'' }),
            Keycode::Comma => Some(if shift { '<' } else { ',' }),
            Keycode::Dot | Keycode::NumpadDecimal => Some(if shift { '>' } else { '.' }),
            Keycode::Slash => Some(if shift { '?' } else { '/' }),
            Keycode::Grave => Some(if shift { '~' } else { '`' }),
            Keycode::NumpadAdd => Some('+'),
            Keycode::NumpadSubtract => Some('-'),
            Keycode::NumpadMultiply => Some('*'),
            Keycode::NumpadDivide => Some('/'),
            _ => None,
        };
        if let Some(ch) = ch { text.push(ch); }
    }
    text
}

fn is_modifier(k: &Keycode) -> bool {
    matches!(
        k,
        Keycode::LShift
            | Keycode::RShift
            | Keycode::LControl
            | Keycode::RControl
            | Keycode::LAlt
            | Keycode::RAlt
            | Keycode::LMeta
            | Keycode::RMeta
            | Keycode::Command
            | Keycode::RCommand
            | Keycode::LOption
            | Keycode::ROption
            | Keycode::CapsLock
    )
}

/// 全屏透明特效层（激光红点、飞行中的小鱼干）。
/// mode: "off" 隐藏；"passive" 显示但鼠标穿透；"laser" 接管鼠标（隐藏光标，右键退出）。
/// 返回特效层左上角的物理坐标。
#[tauri::command]
fn overlay_set(app: AppHandle, mode: String) -> Result<Option<(i32, i32)>, String> {
    let w = app.get_webview_window(OVERLAY).ok_or("没有特效层窗口")?;
    LASER.store(mode == "laser", Ordering::Relaxed);
    if mode == "off" {
        set_shown(&w, false).map_err(|e| e.to_string())?;
        return Ok(None);
    }
    #[cfg(target_os = "macos")]
    {
        // macOS 上跨屏全尺寸覆盖层会被 Space 裁剪，这里对齐主窗口所在屏幕，按逻辑坐标定位。
        let monitor = app
            .get_webview_window(MAIN)
            .and_then(|m| m.current_monitor().ok().flatten())
            .or_else(|| app.primary_monitor().ok().flatten())
            .ok_or("找不到显示器")?;
        let ms = monitor.scale_factor();
        let p = monitor.position().to_logical::<f64>(ms);
        let s = monitor.size().to_logical::<f64>(ms);
        w.set_position(tauri::LogicalPosition::new(p.x, p.y)).map_err(|e| e.to_string())?;
        w.set_size(tauri::LogicalSize::new(s.width, s.height)).map_err(|e| e.to_string())?;
        w.set_ignore_cursor_events(mode != "laser").map_err(|e| e.to_string())?;
        set_shown(&w, true).map_err(|e| e.to_string())?;
        let _ = w.set_always_on_top(true);
        let scale = main_scale();
        return Ok(Some(((p.x * scale).round() as i32, (p.y * scale).round() as i32)));
    }
    #[cfg(not(target_os = "macos"))]
    {
        // 覆盖所有显示器的外接矩形
        let mons = app.available_monitors().map_err(|e| e.to_string())?;
        let (mut x0, mut y0, mut x1, mut y1) = (i32::MAX, i32::MAX, i32::MIN, i32::MIN);
        for m in &mons {
            let (p, s) = (m.position(), m.size());
            x0 = x0.min(p.x);
            y0 = y0.min(p.y);
            x1 = x1.max(p.x + s.width as i32);
            y1 = y1.max(p.y + s.height as i32);
        }
        if mons.is_empty() {
            return Err("找不到显示器".into());
        }
        w.set_position(PhysicalPosition::new(x0, y0)).map_err(|e| e.to_string())?;
        w.set_size(PhysicalSize::new((x1 - x0) as u32, (y1 - y0) as u32)).map_err(|e| e.to_string())?;
        w.set_ignore_cursor_events(mode != "laser").map_err(|e| e.to_string())?;
        set_shown(&w, true).map_err(|e| e.to_string())?;
        let _ = w.set_always_on_top(true);
        Ok(Some((x0, y0)))
    }
}

/// 纸箱里的黑爪拍开鼠标。真实桌面由系统光标完成一次短促、带有退让保护的位移。
#[tauri::command]
fn cardboard_swat(app: AppHandle, x: f64, y: f64, right: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, SetCursorPos};

        let Some(main) = app.get_webview_window(MAIN) else {
            return Ok(());
        };
        if !main.is_visible().unwrap_or(false) {
            return Ok(());
        }
        // 窗口内的网页像素 = 物理像素 / 猫咪窗口的比例（固定后不再等于窗口所在显示器的比例）
        let scale = main_scale();
        let Ok(outer) = main.outer_position() else {
            return Ok(());
        };
        let expected_x = outer.x as f64 + x * scale;
        let expected_y = outer.y as f64 + y * scale;

        if unsafe { GetAsyncKeyState(VK_LBUTTON as i32) < 0 || GetAsyncKeyState(VK_RBUTTON as i32) < 0 } {
            return Ok(());
        }
        let mut start = POINT { x: 0, y: 0 };
        if unsafe { GetCursorPos(&mut start) } == 0 {
            return Err("读不到当前鼠标位置".into());
        }
        if ((start.x as f64 - expected_x).hypot(start.y as f64 - expected_y)) > 28.0 * scale {
            return Ok(());
        }

        let monitor = app
            .monitor_from_point(start.x as f64, start.y as f64)
            .ok()
            .flatten()
            .or_else(|| app.primary_monitor().ok().flatten());
        let (mx0, my0, mx1, my1) = match monitor {
            Some(m) => {
                let p = m.position();
                let s = m.size();
                (p.x, p.y, p.x + s.width as i32, p.y + s.height as i32)
            }
            None => (i32::MIN / 2, i32::MIN / 2, i32::MAX / 2, i32::MAX / 2),
        };

        let mut dir = if right { 1 } else { -1 };
        let room_right = mx1 - start.x;
        let room_left = start.x - mx0;
        let min_room = (36.0 * scale).round() as i32;
        if (dir > 0 && room_right < min_room) || (dir < 0 && room_left < min_room) {
            dir = -dir;
        }
        let push_x = (92.0 * scale).round() as i32 * dir;
        let push_y = (-34.0 * scale).round() as i32;
        let margin = 8;
        let tx = (start.x + push_x).clamp(mx0 + margin, (mx1 - margin).max(mx0 + margin));
        let ty = (start.y + push_y).clamp(my0 + margin, (my1 - margin).max(my0 + margin));
        let dx = tx - start.x;
        let dy = ty - start.y;
        let tol = (14.0 * scale).max(12.0);

        thread::spawn(move || {
            let mut expected = start;
            for step in 1..=7 {
                thread::sleep(Duration::from_millis(12));
                if unsafe { GetAsyncKeyState(VK_LBUTTON as i32) < 0 || GetAsyncKeyState(VK_RBUTTON as i32) < 0 } {
                    break;
                }
                let mut cur = POINT { x: 0, y: 0 };
                if unsafe { GetCursorPos(&mut cur) } == 0 {
                    break;
                }
                if ((cur.x - expected.x) as f64).hypot((cur.y - expected.y) as f64) > tol {
                    break;
                }
                let u = step as f64 / 7.0;
                let eased = 1.0 - (1.0 - u).powi(3);
                let nx = start.x + (dx as f64 * eased).round() as i32;
                let ny = start.y + (dy as f64 * eased).round() as i32;
                if unsafe { SetCursorPos(nx, ny) } == 0 {
                    break;
                }
                expected = POINT { x: nx, y: ny };
            }
        });
    }
    #[cfg(target_os = "macos")]
    {
        let Some(main) = app.get_webview_window(MAIN) else {
            return Ok(());
        };
        if !main.is_visible().unwrap_or(false) {
            return Ok(());
        }
        let scale = main.scale_factor().unwrap_or(1.0);
        let Ok(outer) = main.outer_position() else {
            return Ok(());
        };
        let outer_logical = outer.to_logical::<f64>(scale);
        let expected_x = outer_logical.x + x;
        let expected_y = outer_logical.y + y;

        if macos::left_button_down() || macos::right_button_down() {
            return Ok(());
        }
        let start = macos::cursor_location();
        if (start.0 - expected_x).hypot(start.1 - expected_y) > 28.0 {
            return Ok(());
        }

        let monitor = app
            .monitor_from_point(start.0, start.1)
            .ok()
            .flatten()
            .or_else(|| app.primary_monitor().ok().flatten());
        let (mx0, my0, mx1, my1) = match monitor {
            Some(m) => {
                let ms = m.scale_factor();
                let p = m.position().to_logical::<f64>(ms);
                let s = m.size().to_logical::<f64>(ms);
                (p.x, p.y, p.x + s.width, p.y + s.height)
            }
            None => (-1e6, -1e6, 1e6, 1e6),
        };

        let mut dir = if right { 1.0 } else { -1.0 };
        let room_right = mx1 - start.0;
        let room_left = start.0 - mx0;
        let min_room = 36.0;
        if (dir > 0.0 && room_right < min_room) || (dir < 0.0 && room_left < min_room) {
            dir = -dir;
        }
        let push_x = 92.0 * dir;
        let push_y = -34.0;
        let margin = 8.0;
        let tx = (start.0 + push_x).clamp(mx0 + margin, (mx1 - margin).max(mx0 + margin));
        let ty = (start.1 + push_y).clamp(my0 + margin, (my1 - margin).max(my0 + margin));
        let dx = tx - start.0;
        let dy = ty - start.1;
        let tol = 14.0;

        thread::spawn(move || {
            let mut expected = start;
            for step in 1..=7 {
                thread::sleep(Duration::from_millis(12));
                if macos::left_button_down() || macos::right_button_down() {
                    break;
                }
                let cur = macos::cursor_location();
                if (cur.0 - expected.0).hypot(cur.1 - expected.1) > tol {
                    break;
                }
                let u = step as f64 / 7.0;
                let eased = 1.0 - (1.0 - u).powi(3);
                let nx = start.0 + dx * eased;
                let ny = start.1 + dy * eased;
                if !macos::warp_cursor(nx, ny) {
                    break;
                }
                expected = (nx, ny);
            }
        });
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    let _ = (app, x, y, right);
    Ok(())
}

/// 弹出菜单的初始逻辑尺寸：约 284×420 的卡片，外加四周 10px 透明留白给阴影。
const PANEL: &str = "panel";
const PANEL_W: f64 = 304.0;
// 初始高度只用于首次定位，前端画好卡片后会按实际尺寸调用 fit_panel 校正。
const PANEL_H: f64 = 440.0;
/// 舞台（猫咪窗口）尺寸，与前端 core/stage.ts 一致。
#[cfg(windows)]
const STAGE_W: f64 = 300.0;
#[cfg(windows)]
const STAGE_H: f64 = 400.0;
/// 舞台里猫的水平中心与脚底（与前端 core/stage.ts 一致）。
const PET_X: f64 = 150.0;
const GROUND_Y: f64 = 284.0;
/// 最近一次因失焦而自动收起的时刻。点托盘 / 右键猫时，失焦会先于点击发生，
/// 借此把"再点一次"识别为"收起"，而不是收起后又立刻弹出来。
static PANEL_BLURRED_AT: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
// 编辑器的系统选色、选文件对话框和切到 AI 聊天复制结果都会暂时拿走焦点。
static PANEL_EDITING: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn set_panel_editing(window: tauri::WebviewWindow, editing: bool) -> Result<(), String> {
    if window.label() != PANEL {
        return Err("此命令仅适用于菜单窗口".into());
    }
    PANEL_EDITING.store(editing, Ordering::Relaxed);
    Ok(())
}

/// 猫在桌面上时，菜单贴着它身旁、底边与猫脚对齐；猫被收起时，出现在鼠标所在屏幕的右下角（托盘附近）。
/// 自动隐藏的任务栏平时不占工作区，但鼠标一到屏幕边缘就会弹出来，盖住贴边的菜单。
/// 返回它在这块显示器上弹出时会盖住的宽度（物理像素）：左、上、右、下。
#[cfg(windows)]
fn autohide_taskbar_insets((x0, y0, x1, y1): (i32, i32, i32, i32)) -> [i32; 4] {
    use windows_sys::Win32::UI::Shell::{
        SHAppBarMessage, ABE_BOTTOM, ABE_LEFT, ABE_RIGHT, ABE_TOP, ABM_GETSTATE, ABM_GETTASKBARPOS, ABS_AUTOHIDE,
        APPBARDATA,
    };
    let mut bar: APPBARDATA = unsafe { std::mem::zeroed() };
    bar.cbSize = std::mem::size_of::<APPBARDATA>() as u32;
    if (unsafe { SHAppBarMessage(ABM_GETSTATE, &mut bar) } as u32) & ABS_AUTOHIDE == 0
        || unsafe { SHAppBarMessage(ABM_GETTASKBARPOS, &mut bar) } == 0
    {
        return [0; 4];
    }
    let r = bar.rc;
    if r.right <= x0 || r.left >= x1 || r.bottom <= y0 || r.top >= y1 {
        return [0; 4]; // 任务栏在别的显示器上
    }
    match bar.uEdge {
        ABE_LEFT => [r.right - x0, 0, 0, 0],
        ABE_TOP => [0, r.bottom - y0, 0, 0],
        ABE_RIGHT => [0, 0, x1 - r.left, 0],
        ABE_BOTTOM => [0, 0, 0, y1 - r.top],
        _ => [0; 4],
    }
}

#[cfg(not(windows))]
fn autohide_taskbar_insets(_: (i32, i32, i32, i32)) -> [i32; 4] {
    [0; 4]
}

/// 菜单窗口的落点：逻辑坐标，以及落点所在显示器的缩放比例。
#[derive(Clone, Copy)]
struct PanelSpot {
    x: f64,
    y: f64,
    #[cfg_attr(not(windows), allow(dead_code))]
    scale: f64,
}

impl PanelSpot {
    /// Windows 上用物理坐标：逻辑坐标会按菜单窗口当前所在显示器换算，
    /// 菜单上次留在另一块缩放比例不同的屏幕上时就会放错地方。
    fn position(self) -> tauri::Position {
        #[cfg(windows)]
        return tauri::Position::Physical(PhysicalPosition::new(
            (self.x * self.scale).round() as i32,
            (self.y * self.scale).round() as i32,
        ));
        #[cfg(not(windows))]
        tauri::Position::Logical(tauri::LogicalPosition::new(self.x, self.y))
    }
}

/// 按菜单窗口的实际尺寸（逻辑像素）定位：卡片底边贴着猫脚，整张卡片留在工作区内。
fn panel_position(app: &AppHandle, (panel_w, panel_h): (f64, f64)) -> Option<PanelSpot> {
    let main = app.get_webview_window(MAIN)?;
    let pet_shown = main.is_visible().unwrap_or(false);
    // 猫脚底的物理坐标：窗口物理尺寸 = 舞台 × main_scale()，Windows 上固定比例后它不一定等于所在显示器的比例。
    let foot = main.outer_position().ok().filter(|_| pet_shown).map(|pos| {
        let s = main_scale();
        (pos.x as f64 + PET_X * s, pos.y as f64 + GROUND_Y * s)
    });
    let near_cursor = || {
        #[cfg(target_os = "macos")]
        {
            let (cx, cy) = macos::cursor_location();
            return app.monitor_from_point(cx, cy).ok().flatten();
        }
        #[cfg(not(target_os = "macos"))]
        app.cursor_position().ok().and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
    };
    // 窗口可能大半压在隔壁屏幕上，按脚下那块屏幕算（脚底正好在屏幕下沿，往上取一个像素）。
    #[cfg(windows)]
    let under_pet = || foot.and_then(|(x, y)| app.monitor_from_point(x, y - 1.0).ok().flatten());
    #[cfg(not(windows))]
    let under_pet = || main.current_monitor().ok().flatten();
    let monitor = if pet_shown { under_pet() } else { near_cursor() }
        .or_else(|| main.current_monitor().ok().flatten())
        .or_else(|| main.primary_monitor().ok().flatten())?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    // 工作区里没扣掉的自动隐藏任务栏也要让开（物理像素里算，再换成逻辑像素）。
    let (mx, my) = (monitor.position().x, monitor.position().y);
    let (mw, mh) = (monitor.size().width as i32, monitor.size().height as i32);
    let [il, it, ir, ib] = autohide_taskbar_insets((mx, my, mx + mw, my + mh));
    let left = area.position.x.max(mx + il);
    let top = area.position.y.max(my + it);
    let right = (area.position.x + area.size.width as i32).min(mx + mw - ir);
    let bottom = (area.position.y + area.size.height as i32).min(my + mh - ib);
    let (ax, ay) = (left as f64 / scale, top as f64 / scale);
    let (aw, ah) = ((right - left).max(0) as f64 / scale, (bottom - top).max(0) as f64 / scale);
    // 透明留白可以越过屏幕边缘，卡片本身离边缘至少 6px。
    let inset = 10.0 - 6.0;
    let (min_x, max_x) = (ax - inset, ax + aw - panel_w + inset);
    let (min_y, max_y) = (ay - inset, ay + ah - panel_h + inset);
    let (x, y) = match foot {
        Some((fx, fy)) => {
            let (cx, feet) = (fx / scale, fy / scale);
            let right = cx + 64.0;
            let x = if right + panel_w <= ax + aw + inset { right } else { cx - 64.0 - panel_w };
            (x, feet - panel_h + 10.0)
        }
        _ => {
            #[cfg(target_os = "macos")]
            { (max_x - 6.0, min_y + 6.0) }
            #[cfg(not(target_os = "macos"))]
            { (max_x - 6.0, max_y - 6.0) }
        }
    };
    Some(PanelSpot { x: x.clamp(min_x, max_x.max(min_x)), y: y.clamp(min_y, max_y.max(min_y)), scale })
}

/// 菜单按卡片实际高度调整窗口时，一并重新定位。窗口从顶部往下长，不重新定位的话底部会越过任务栏。
#[tauri::command]
fn fit_panel(app: AppHandle, window: tauri::WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    window.set_size(tauri::LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
    if let Some(spot) = panel_position(&app, (width, height)) {
        window.set_position(spot.position()).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// Build on a worker so WebView2 can process window creation on the UI thread.
#[tauri::command]
async fn open_panel(app: AppHandle) -> Result<(), String> {
    present_panel(app, true).await
}

/// `toggle` 为 true 时像开关一样：已打开就收起。托盘的"检查更新"需要的是"一定打开"。
async fn present_panel(app: AppHandle, toggle: bool) -> Result<(), String> {
    static OPENING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = OPENING.lock().map_err(|e| e.to_string())?;
    let existing = app.get_webview_window(PANEL);
    let size = existing.as_ref().and_then(|p| Some(p.inner_size().ok()?.to_logical::<f64>(p.scale_factor().ok()?)))
        .map_or((PANEL_W, PANEL_H), |s| (s.width, s.height));
    let spot = panel_position(&app, size);
    if let Some(panel) = existing {
        if toggle && panel.is_visible().unwrap_or(false) {
            return set_shown(&panel, false).map_err(|e| e.to_string());
        }
        let just_closed = PANEL_BLURRED_AT
            .lock()
            .ok()
            .and_then(|t| *t)
            .is_some_and(|t| t.elapsed() < std::time::Duration::from_millis(350));
        if toggle && just_closed {
            return Ok(());
        }
        if let Some(spot) = spot {
            let _ = panel.set_position(spot.position());
        }
        set_shown(&panel, true).map_err(|e| e.to_string())?;
        return panel.set_focus().map_err(|e| e.to_string());
    }
    // 首次创建保持隐藏，由前端画好卡片后再显示并取得焦点，避免白屏闪烁。
    let mut builder = WebviewWindowBuilder::new(&app, PANEL, WebviewUrl::App("panel.html".into()))
        .title("摸喵")
        .inner_size(PANEL_W, PANEL_H)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .visible(false);
    builder = match spot {
        Some(spot) => builder.position(spot.x, spot.y),
        None => builder.center(),
    };
    let panel = builder.build().map_err(|e| e.to_string())?;
    // 创建时的逻辑坐标按哪块屏幕换算由系统决定；显示前再按物理坐标摆正。
    #[cfg(windows)]
    if let Some(spot) = spot {
        let _ = panel.set_position(spot.position());
    }
    let handle = panel.clone();
    panel.on_window_event(move |event| {
        if let tauri::WindowEvent::Focused(false) = event {
            if !PANEL_EDITING.load(Ordering::Relaxed) && handle.is_visible().unwrap_or(false) {
                if let Ok(mut t) = PANEL_BLURRED_AT.lock() {
                    *t = Some(std::time::Instant::now());
                }
                let _ = set_shown(&handle, false);
            }
        }
    });
    Ok(())
}

fn open_panel_from_tray(app: &AppHandle, toggle: bool) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = present_panel(handle, toggle).await { eprintln!("无法打开菜单：{error}"); }
    });
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    TrayIconBuilder::with_id("main-tray")
        .icon(app.default_window_icon().cloned().expect("缺少应用图标"))
        .tooltip("摸喵 · 左键菜单 · 右键显示/隐藏")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                match button {
                    MouseButton::Left => open_panel_from_tray(tray.app_handle(), true),
                    MouseButton::Right => toggle_pet_from_tray(tray.app_handle()),
                    _ => {}
                }
            }
        })
        .build(app)?;
    Ok(())
}

/// 开机自启动是否开启（Windows：当前用户的启动项，无需管理员权限）。
#[tauri::command]
fn autostart_get(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

/// 打开或关闭开机自启动，返回系统里实际的状态。
#[tauri::command]
fn autostart_set(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let launcher = app.autolaunch();
    if enabled { launcher.enable() } else { launcher.disable() }.map_err(|e| e.to_string())?;
    launcher.is_enabled().map_err(|e| e.to_string())
}

/// Windows：猫咪窗口和特效层固定按各显示器中最高的缩放比例工作，跨屏时不再缩放、挪动（见 dpi_windows.rs）。
/// 只在启动时决定一次；之后插上更高缩放比例的显示器，猫在那块屏幕上最大只画到这个比例。
#[cfg(windows)]
fn pin_stage_scale(app: &AppHandle, main: &tauri::WebviewWindow) {
    let Some(scale) = app
        .available_monitors()
        .ok()
        .and_then(|list| list.iter().map(|m| m.scale_factor()).reduce(f64::max))
        .filter(|s| s.is_finite() && *s > 0.0)
    else {
        return;
    };
    // 特效层铺满所有显示器：一定不能让系统再缩放、挪动它。网页比例固定不了时，前端按 devicePixelRatio 换算。
    if let Some(overlay) = app.get_webview_window(OVERLAY) {
        if dpi_windows::hold_size(&overlay) {
            dpi_windows::pin_page_scale(&overlay, scale);
        }
    }
    if !dpi_windows::pin(main, scale) {
        eprintln!("[deskpals] 无法固定猫咪窗口的缩放比例，将跟随所在显示器缩放");
        return;
    }
    set_main_scale(scale);
    STAGE_PINNED.store(true, Ordering::Relaxed);
    let size = PhysicalSize::new((STAGE_W * scale).round() as u32, (STAGE_H * scale).round() as u32);
    if let Err(e) = main.set_size(size) {
        eprintln!("[deskpals] 无法调整猫咪窗口大小：{e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// AI 客户端调用的钩子入口：`MoMeow --momeow-hook <client>`，不启动界面。
pub fn hook_main(client: Option<&str>) {
    agent_hooks::hook_main(client)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .manage(updater::UpdateState::default())
        .invoke_handler(tauri::generate_handler![
            work_area_at,
            monitors,
            stage_scale,
            set_cursor_rate,
            set_perch_target,
            refresh_desktop,
            overlay_set,
            cardboard_swat,
            open_panel,
            set_window_shown,
            set_pet_capture_excluded,
            fit_panel,
            set_panel_editing,
            quit_app,
            autostart_get,
            autostart_set,
            chat_pet::enable_chat_pet,
            chat_pet::chat_pet_clients,
            chat_pet::read_chat_pet,
            chat_pet::ack_chat_pet,
            agent_hooks::agent_hooks_status,
            agent_hooks::agent_hooks_enable,
            agent_hooks::agent_hooks_disable,
            agent_hooks::read_agent_events,
            pet_vision::pet_vision_request,
            updater::update_info,
            updater::update_check,
            updater::update_install,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            if let Some(main) = app.get_webview_window(MAIN) {
                if let Ok(scale) = main.scale_factor() {
                    set_main_scale(scale);
                }
                #[cfg(windows)]
                pin_stage_scale(app.handle(), &main);
                if let Ok(pos) = main.outer_position() {
                    update_pet_center(pos);
                }
                main.on_window_event(|event| match event {
                    tauri::WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
                        if !STAGE_PINNED.load(Ordering::Relaxed) {
                            set_main_scale(*scale_factor);
                        }
                    }
                    tauri::WindowEvent::Moved(pos) => {
                        update_pet_center(*pos);
                    }
                    _ => {}
                });
            }

            // 特效层一开始就是收起的，不经过 set_shown；猫的窗口常驻桌面，一直保持低内存（见 memory_windows.rs）。
            #[cfg(windows)]
            for label in [MAIN, OVERLAY] {
                if let Some(w) = app.get_webview_window(label) {
                    memory_windows::set_low(w.as_ref(), true);
                }
            }

            build_tray(app)?;
            spawn_input_poller(app.handle().clone());
            spawn_window_poller(app.handle().clone());
            spawn_fullscreen_watcher(app.handle().clone());
            updater::spawn_checker(app.handle().clone());
            #[cfg(windows)]
            legacy::spawn(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("摸喵启动失败");
}
