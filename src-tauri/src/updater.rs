//! 自动更新：读取 GitHub Releases 上的 latest.json → 比较版本 → 下载、验签 → 静默安装并重启。
//!
//! 检查和安装都在 Rust 端完成，前端只负责展示（托盘菜单项 + 菜单面板里的更新条），
//! 所以前端不需要任何 updater 权限。
//!
//! 事件：
//!   · `update-status`     发现新版本 / 手动检查有结果时广播，载荷是 [`UpdateInfo`]
//!   · `update-progress`   下载进度，发给菜单面板
//!   · `update-installing` 即将退出安装，发给桌宠窗口让它先存档

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::menu::MenuItem;
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_updater::{Update, UpdaterExt};

/// 托盘菜单里"检查更新 / 更新到 vX"那一项的 id
pub const TRAY_ITEM: &str = "update";
/// 启动后多久做第一次检查（别和开机时的其他程序抢网络）
const FIRST_CHECK: Duration = Duration::from_secs(30);
/// 之后每隔多久再查一次
const RECHECK: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Default)]
pub struct UpdateState {
    pending: Mutex<Option<Update>>,
    installing: AtomicBool,
    /// 用户点了托盘的"检查更新"：菜单面板下次打开时替用户查一次并给出结果
    check_requested: AtomicBool,
    tray_item: Mutex<Option<MenuItem<Wry>>>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    current: String,
    latest: Option<String>,
    notes: Option<String>,
    installing: bool,
    check_requested: bool,
}

#[derive(Serialize, Clone)]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn info(app: &AppHandle) -> UpdateInfo {
    let state = app.state::<UpdateState>();
    let pending = lock(&state.pending);
    UpdateInfo {
        current: app.package_info().version.to_string(),
        latest: pending.as_ref().map(|u| u.version.clone()),
        notes: pending.as_ref().and_then(|u| u.body.clone()).filter(|s| !s.trim().is_empty()),
        installing: state.installing.load(Ordering::SeqCst),
        check_requested: false,
    }
}

fn refresh_tray(app: &AppHandle, latest: Option<&str>) {
    let state = app.state::<UpdateState>();
    let item = lock(&state.tray_item).clone();
    if let Some(item) = item {
        let text = match latest {
            Some(v) => format!("✨ 更新到 v{v}"),
            None => "检查更新".to_string(),
        };
        let _ = item.set_text(text);
    }
}

/// 托盘菜单建好后登记"检查更新"那一项，之后有新版本时改它的文字
pub fn register_tray_item(app: &AppHandle, item: MenuItem<Wry>) {
    *lock(&app.state::<UpdateState>().tray_item) = Some(item);
}

async fn check(app: &AppHandle) -> Result<UpdateInfo, String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let state = app.state::<UpdateState>();
    let changed = {
        let mut pending = lock(&state.pending);
        let changed = pending.as_ref().map(|u| &u.version) != update.as_ref().map(|u| &u.version);
        *pending = update;
        changed
    };
    let info = info(app);
    if changed {
        refresh_tray(app, info.latest.as_deref());
        let _ = app.emit("update-status", &info);
    }
    Ok(info)
}

/// 后台定时检查。开发构建（`tauri dev`）不自动检查，免得调试时被打扰；手动检查仍然可用。
pub fn spawn_checker(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    thread::spawn(move || {
        thread::sleep(FIRST_CHECK);
        loop {
            if !app.state::<UpdateState>().installing.load(Ordering::SeqCst) {
                if let Err(error) = tauri::async_runtime::block_on(check(&app)) {
                    eprintln!("检查更新失败：{error}");
                }
            }
            thread::sleep(RECHECK);
        }
    });
}

/// 托盘点了"检查更新 / 更新到 vX"：记下请求，由菜单面板打开后展示结果
pub fn request_check(app: &AppHandle) {
    app.state::<UpdateState>().check_requested.store(true, Ordering::SeqCst);
}

/// 菜单面板打开时读取当前已知的更新状态（不联网）
#[tauri::command]
pub fn update_info(app: AppHandle) -> UpdateInfo {
    let requested = app.state::<UpdateState>().check_requested.swap(false, Ordering::SeqCst);
    UpdateInfo { check_requested: requested, ..info(&app) }
}

/// 立刻联网检查一次
#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<UpdateInfo, String> {
    check(&app).await
}

/// 下载并安装。Windows 上安装程序启动后本进程会直接退出，安装完成后自动重新打开。
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    let state = app.state::<UpdateState>();
    if state.installing.swap(true, Ordering::SeqCst) {
        return Err("已经在更新了".into());
    }
    let result = install(&app).await;
    // 能走到这里说明没有成功退出去安装
    state.installing.store(false, Ordering::SeqCst);
    result
}

async fn install(app: &AppHandle) -> Result<(), String> {
    let update = lock(&app.state::<UpdateState>().pending).clone().ok_or("没有可安装的新版本")?;
    // 下载要几秒，先让桌宠存档，安装时进程会被直接结束
    let _ = app.emit_to(crate::MAIN, "update-installing", &update.version);

    let mut downloaded = 0u64;
    let mut last = Instant::now() - Duration::from_secs(1);
    let progress = app.clone();
    let done = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                if last.elapsed() >= Duration::from_millis(100) {
                    last = Instant::now();
                    let _ = progress.emit("update-progress", Progress { downloaded, total });
                }
            },
            move || {
                let _ = done.emit("update-progress", Progress { downloaded: 1, total: Some(1) });
            },
        )
        .await
        .map_err(|e| e.to_string())?;
    // macOS / Linux 不会自动退出，需要手动重启进入新版本
    app.restart();
}
