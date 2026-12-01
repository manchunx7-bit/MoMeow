//! 摸鱼搭子 MoyuPals 桌面端外壳
//!
//! Rust 端只做"操作系统层"的事情，所有宠物逻辑都在前端：
//!   · 透明 / 置顶 / 无边框窗口（见 tauri.conf.json）
//!   · 全局光标位置 + 按键"次数"轮询（隐私：从不读取、上报按了哪个键）
//!   · 查询显示器工作区（让宠物站在任务栏上、在多块屏幕间串门）
//!   · 感知前台窗口的位置（让宠物跳上窗口顶部）
//!   · 系统托盘菜单
//!   · 自动更新（见 updater.rs）

mod desktop;
mod updater;

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::thread;
use std::time::Duration;

use device_query::{DeviceQuery, DeviceState, Keycode};
use serde::Serialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

const MAIN: &str = "main";
const OVERLAY: &str = "overlay";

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
    /// 其中回车、退格、空格各几次 —— 只区分这三类，用于猫的反应（盖章、捂眼睛……）
    enter: u32,
    back: u32,
    space: u32,
    /// 鼠标左键是否按住
    down: bool,
}

#[derive(Serialize)]
struct Rect {
    x: i32,
    y: i32,
    w: u32,
    h: u32,
}

/// 返回包含该点（物理像素）的显示器工作区，即去掉任务栏后的区域
#[tauri::command]
fn work_area_at(app: AppHandle, x: f64, y: f64) -> Result<Rect, String> {
    let monitor = app
        .monitor_from_point(x, y)
        .map_err(|e| e.to_string())?
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or_else(|| "找不到显示器".to_string())?;
    let wa = monitor.work_area();
    Ok(Rect {
        x: wa.position.x,
        y: wa.position.y,
        w: wa.size.width,
        h: wa.size.height,
    })
}

/// 所有显示器的工作区（物理像素）
#[tauri::command]
fn monitors(app: AppHandle) -> Result<Vec<Rect>, String> {
    let list = app.available_monitors().map_err(|e| e.to_string())?;
    Ok(list
        .iter()
        .map(|m| {
            let wa = m.work_area();
            Rect {
                x: wa.position.x,
                y: wa.position.y,
                w: wa.size.width,
                h: wa.size.height,
            }
        })
        .collect())
}

/// 桌宠正在跳向或站着的窗口（0 = 没有）。
static PERCH_TARGET: AtomicI64 = AtomicI64::new(0);

#[tauri::command]
fn set_perch_target(hwnd: Option<i64>) {
    PERCH_TARGET.store(hwnd.unwrap_or(0), Ordering::Release);
    REFRESH_DESKTOP.store(true, Ordering::Release);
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
static REFRESH_DESKTOP: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn refresh_desktop() {
    REFRESH_DESKTOP.store(true, Ordering::Relaxed);
}

/// 30Hz 轮询前台窗口和落脚窗口，有变化才通知前端
fn spawn_window_poller(app: AppHandle) {
    thread::spawn(move || {
        let mut last_fg: Option<desktop::WinInfo> = None;
        let mut last_sent: Option<DesktopWindows> = None;
        loop {
            // 前台是自己（刚点了猫）时沿用上一次的前台窗口，免得误判"你切走了"
            last_fg = match desktop::foreground_window() {
                Ok(fg) => fg,
                Err(()) => last_fg.and_then(|w| desktop::window_info(w.hwnd)),
            };
            let refresh = REFRESH_DESKTOP.swap(false, Ordering::AcqRel);
            let target = PERCH_TARGET.load(Ordering::Acquire);
            let msg = DesktopWindows {
                fg: last_fg,
                perch: if target != 0 { desktop::window_info(target) } else { None },
                perch_target: (target != 0).then_some(target),
            };
            if (refresh || last_sent.as_ref() != Some(&msg))
                && app.emit_to(MAIN, "desktop-windows", &msg).is_ok()
            {
                last_sent = Some(msg);
            }
            thread::sleep(Duration::from_millis(33));
        }
    });
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn make_device_state() -> Option<DeviceState> {
    // macOS 需要"辅助功能"权限，没有权限时 new() 会 panic，所以用 checked_new
    #[cfg(target_os = "macos")]
    {
        DeviceState::checked_new()
    }
    #[cfg(not(target_os = "macos"))]
    {
        Some(DeviceState::new())
    }
}

#[cfg(windows)]
fn last_input_tick() -> Option<u32> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    (unsafe { GetLastInputInfo(&mut info) } != 0).then_some(info.dwTime)
}

#[cfg(not(windows))]
fn last_input_tick() -> Option<u32> {
    None
}

/// 60Hz 轮询全局鼠标和键盘状态，只在有变化时通知前端
fn spawn_input_poller(app: AppHandle) {
    thread::spawn(move || {
        let Some(state) = make_device_state() else {
            eprintln!("[deskpals] 无法读取全局输入（macOS 请在系统设置中授予辅助功能权限）");
            return;
        };
        let mut last_input = last_input_tick();
        let mut prev_keys: HashSet<Keycode> = HashSet::new();
        let mut last: (i32, i32, bool) = (i32::MIN, i32::MIN, false);
        loop {
            let mouse = state.get_mouse();
            let keys: HashSet<Keycode> = state.get_keys().into_iter().collect();
            let pressed: Vec<Keycode> = keys.difference(&prev_keys).copied().collect();

            // 快捷键：Ctrl+Alt+L 激光笔、Ctrl+Alt+F 扔小鱼干；激光笔开着时 Esc 退出
            let ctrl = keys.contains(&Keycode::LControl) || keys.contains(&Keycode::RControl);
            let alt = keys.contains(&Keycode::LAlt) || keys.contains(&Keycode::RAlt);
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
            prev_keys = keys;

            // button_pressed 从 1 开始编号，1 = 左键
            let down = mouse.button_pressed.get(1).copied().unwrap_or(false);
            let (x, y) = mouse.coords;
            let tick = last_input_tick();
            let active = tick.zip(last_input).is_some_and(|(now, prev)| now != prev)
                || !pressed.is_empty() || (last.0 != i32::MIN && (x, y, down) != last);
            last_input = tick;
            if active || (x, y, down) != last {
                last = (x, y, down);
                // 发给所有窗口：主窗口（猫）和特效层（激光红点）都要用
                let caret = if typed > 0 { desktop::foreground_caret() } else { None };
                let _ = app.emit(
                    "global-input",
                    GlobalInput { active, x, y, caret, keys: typed, enter, back, space, down },
                );
            }
            thread::sleep(Duration::from_millis(16));
        }
    });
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
        w.hide().map_err(|e| e.to_string())?;
        return Ok(None);
    }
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
    w.show().map_err(|e| e.to_string())?;
    let _ = w.set_always_on_top(true);
    Ok(Some((x0, y0)))
}

/// 弹出菜单的初始逻辑尺寸：284×362 的卡片，外加四周 10px 透明留白给阴影（前端会按实际内容微调）。
const PANEL: &str = "panel";
const PANEL_W: f64 = 304.0;
const PANEL_H: f64 = 382.0;
/// 舞台里猫的水平中心与脚底（与前端 core/stage.ts 一致）。
const PET_X: f64 = 150.0;
const GROUND_Y: f64 = 284.0;
/// 最近一次因失焦而自动收起的时刻。点托盘 / 右键猫时，失焦会先于点击发生，
/// 借此把"再点一次"识别为"收起"，而不是收起后又立刻弹出来。
static PANEL_BLURRED_AT: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

/// 猫在桌面上时，菜单贴着它身旁、底边与猫脚对齐；猫被收起时，出现在鼠标所在屏幕的右下角（托盘附近）。
fn panel_position(app: &AppHandle) -> Option<(f64, f64)> {
    let main = app.get_webview_window(MAIN)?;
    let pet_shown = main.is_visible().unwrap_or(false);
    let near_cursor = || {
        app.cursor_position().ok().and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
    };
    let monitor = if pet_shown { main.current_monitor().ok().flatten() } else { near_cursor() }
        .or_else(|| main.current_monitor().ok().flatten())
        .or_else(|| main.primary_monitor().ok().flatten())?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let (ax, ay) = (area.position.x as f64 / scale, area.position.y as f64 / scale);
    let (aw, ah) = (area.size.width as f64 / scale, area.size.height as f64 / scale);
    // 透明留白可以越过屏幕边缘，卡片本身离边缘至少 6px。
    let inset = 10.0 - 6.0;
    let (min_x, max_x) = (ax - inset, ax + aw - PANEL_W + inset);
    let (min_y, max_y) = (ay - inset, ay + ah - PANEL_H + inset);
    let (x, y) = match main.outer_position() {
        Ok(pos) if pet_shown => {
            let pos = pos.to_logical::<f64>(scale);
            let (cx, feet) = (pos.x + PET_X, pos.y + GROUND_Y);
            let right = cx + 64.0;
            let x = if right + PANEL_W <= ax + aw + inset { right } else { cx - 64.0 - PANEL_W };
            (x, feet - PANEL_H + 10.0)
        }
        _ => (max_x - 6.0, max_y - 6.0),
    };
    Some((x.clamp(min_x, max_x.max(min_x)), y.clamp(min_y, max_y.max(min_y))))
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
    let spot = panel_position(&app);
    if let Some(panel) = app.get_webview_window(PANEL) {
        if toggle && panel.is_visible().unwrap_or(false) {
            return panel.hide().map_err(|e| e.to_string());
        }
        let just_closed = PANEL_BLURRED_AT
            .lock()
            .ok()
            .and_then(|t| *t)
            .is_some_and(|t| t.elapsed() < std::time::Duration::from_millis(350));
        if toggle && just_closed {
            return Ok(());
        }
        if let Some((x, y)) = spot {
            let _ = panel.set_position(tauri::LogicalPosition::new(x, y));
        }
        panel.show().map_err(|e| e.to_string())?;
        return panel.set_focus().map_err(|e| e.to_string());
    }
    // 首次创建保持隐藏，由前端画好卡片后再显示并取得焦点，避免白屏闪烁。
    let mut builder = WebviewWindowBuilder::new(&app, PANEL, WebviewUrl::App("panel.html".into()))
        .title("摸鱼搭子")
        .inner_size(PANEL_W, PANEL_H)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false);
    builder = match spot {
        Some((x, y)) => builder.position(x, y),
        None => builder.center(),
    };
    let panel = builder.build().map_err(|e| e.to_string())?;
    let handle = panel.clone();
    panel.on_window_event(move |event| {
        if let tauri::WindowEvent::Focused(false) = event {
            if handle.is_visible().unwrap_or(false) {
                if let Ok(mut t) = PANEL_BLURRED_AT.lock() {
                    *t = Some(std::time::Instant::now());
                }
                let _ = handle.hide();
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
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let update = item(updater::TRAY_ITEM, "检查更新")?;
    updater::register_tray_item(app.handle(), update.clone());
    let menu = Menu::with_items(
        app,
        &[
            &item("open-panel", "打开菜单")?,
            &item("toggle-visible", "显示 / 收起桌宠")?,
            &PredefinedMenuItem::separator(app)?,
            &item("treat", "扔小鱼干（Ctrl+Alt+F）")?,
            &item("toggle-laser", "玩激光笔（Ctrl+Alt+L）")?,
            &PredefinedMenuItem::separator(app)?,
            &update,
            &item("quit", "退出")?,
        ],
    )?;

    TrayIconBuilder::with_id("main-tray")
        .icon(app.default_window_icon().cloned().expect("缺少应用图标"))
        .tooltip("摸鱼搭子 MoyuPals")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-panel" => open_panel_from_tray(app, true),
            // 更新的结果统一在菜单面板里展示（有新版本时就是"立即更新"按钮）
            updater::TRAY_ITEM => {
                updater::request_check(app);
                open_panel_from_tray(app, false);
            }
            "quit" => app.exit(0),
            id => { let _ = app.emit_to(MAIN, "menu-action", id); }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                open_panel_from_tray(tray.app_handle(), true);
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .manage(updater::UpdateState::default())
        .invoke_handler(tauri::generate_handler![
            work_area_at,
            monitors,
            set_perch_target,
            refresh_desktop,
            overlay_set,
            open_panel,
            quit_app,
            autostart_get,
            autostart_set,
            updater::update_info,
            updater::update_check,
            updater::update_install,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            build_tray(app)?;
            spawn_input_poller(app.handle().clone());
            spawn_window_poller(app.handle().clone());
            updater::spawn_checker(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("摸鱼搭子启动失败");
}
