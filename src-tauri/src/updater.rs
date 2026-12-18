//! 自动更新：读取 GitHub Releases 上的 latest.json → 比较版本 → 下载、验签 → 静默安装并重启。
//!
//! 检查和安装都在 Rust 端完成，前端只负责展示（头顶按钮和菜单更新条），
//! 所以前端不需要任何 updater 权限。
//!
//! 事件：
//!   · `update-status`     发现新版本 / 手动检查有结果时广播，载荷是 [`UpdateInfo`]
//!   · `update-progress`   下载进度，广播给两个窗口
//!   · `update-installing` 即将退出安装，发给桌宠窗口让它先存档

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// 启动后多久做第一次检查（别和开机时的其他程序抢网络）
const FIRST_CHECK: Duration = Duration::from_secs(30);
/// 之后每隔多久再查一次
const RECHECK: Duration = Duration::from_secs(6 * 60 * 60);
const RETRY: Duration = Duration::from_secs(10 * 60);

#[derive(Default)]
pub struct UpdateState {
    pending: Mutex<Option<Update>>,
    installing: AtomicBool,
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
    if let Some(tray) = app.tray_by_id("main-tray") {
        let text = match latest {
            Some(v) => format!("摸喵 · 有新版本 v{v} · 左键菜单 · 右键显示/隐藏"),
            None => "摸喵 · 左键菜单 · 右键显示/隐藏".to_string(),
        };
        let _ = tray.set_tooltip(Some(text));
    }
}

fn check_error(error: Error) -> String {
    eprintln!("检查更新失败：{error}");
    match error {
        Error::ReleaseNotFound | Error::Serialization(_) | Error::Semver(_) =>
            "更新清单暂时不可用，稍后会自动重试。",
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) =>
            "新版暂时没有适合这台电脑的安装包。",
        Error::Reqwest(e) if e.is_timeout() => "检查更新超时，请稍后再试。",
        Error::Reqwest(e) if e.is_connect() => "无法连接 GitHub，请检查网络后重试。",
        _ => "暂时无法检查更新，请稍后重试。",
    }.into()
}

async fn check(app: &AppHandle) -> Result<UpdateInfo, String> {
    let update = app
        .updater()
        .map_err(check_error)?
        .check()
        .await
        .map_err(check_error)?;
    let state = app.state::<UpdateState>();
    let changed = {
        let mut pending = lock(&state.pending);
        if state.installing.load(Ordering::SeqCst) {
            drop(pending);
            return Ok(info(app));
        }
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
            let failed = !app.state::<UpdateState>().installing.load(Ordering::SeqCst)
                && tauri::async_runtime::block_on(check(&app)).is_err();
            thread::sleep(if failed { RETRY } else { RECHECK });
        }
    });
}

/// 菜单面板打开时读取当前已知的更新状态（不联网）
#[tauri::command]
pub fn update_info(app: AppHandle) -> UpdateInfo {
    info(&app)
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
    let _ = app.emit("update-status", info(&app));
    let result = install(&app).await;
    // 能走到这里说明没有成功退出去安装
    state.installing.store(false, Ordering::SeqCst);
    let _ = app.emit("update-status", info(&app));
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
