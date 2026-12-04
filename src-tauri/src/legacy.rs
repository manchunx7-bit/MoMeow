//! 从旧名字「摸鱼搭子 MoyuPals」（v0.1 – v0.2）迁移到「摸喵 MoMeow」。
//!
//! 产品名变了，安装程序会把新版装进 `%LOCALAPPDATA%\MoMeow`，旧版仍留在原处，
//! 开机自启也还指向旧的 MoyuPals.exe。结果是每次开机启动的都是旧版，它又提示更新。
//! 这里在新版启动后做一次性清理：
//!   1. 旧版开着开机自启 → 改为给 MoMeow 开启；
//!   2. 静默运行旧版自带的卸载程序（不带 /DELETEAPPDATA，设置与猫的状态都保留，
//!      新旧版本共用同一个 com.deskpals.pet 数据目录）。
//! 找不到旧版时什么都不做，所以每次启动调用都没有副作用。

use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

const OLD_NAME: &str = "MoyuPals";
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        // 等升级流程里的旧进程完全退出，也不和启动抢资源。
        thread::sleep(Duration::from_secs(10));
        migrate(&app);
    });
}

fn migrate(app: &AppHandle) {
    if reg(&["query", RUN_KEY, "/v", OLD_NAME]).is_some() {
        let _ = app.autolaunch().enable();
        let _ = reg(&["delete", RUN_KEY, "/v", OLD_NAME, "/f"]);
    }

    let Some(dir) = old_install_dirs().into_iter().find(|d| d.join("uninstall.exe").is_file()) else {
        return;
    };
    if is_current_install(&dir) {
        return;
    }
    let _ = Command::new(dir.join("uninstall.exe"))
        .arg("/S")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

/// 旧版可能的安装目录：安装程序记在注册表里的位置（用户可能改过目录），以及默认位置。
/// reg.exe 按系统代码页输出，含中文的路径可能解析不出来，所以默认位置始终作为后备。
fn old_install_dirs() -> Vec<PathBuf> {
    let key = format!(r"HKCU\Software\{OLD_NAME}\{OLD_NAME}");
    let from_registry = reg(&["query", &key, "/ve"]).and_then(|out| {
        out.lines()
            .find_map(|line| line.split_once("REG_SZ").map(|(_, v)| v.trim().to_owned()))
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
    });
    let default = std::env::var_os("LOCALAPPDATA").map(|d| Path::new(&d).join(OLD_NAME));
    from_registry.into_iter().chain(default).collect()
}

/// 防御：万一当前程序就运行在旧目录里，绝不能把自己卸掉。
fn is_current_install(dir: &Path) -> bool {
    let (Ok(exe), Ok(dir)) = (std::env::current_exe(), dir.canonicalize()) else {
        return true;
    };
    exe.canonicalize().map(|exe| exe.starts_with(&dir)).unwrap_or(true)
}

/// 调用 reg.exe，成功时返回输出文本。
fn reg(args: &[&str]) -> Option<String> {
    let out = Command::new("reg")
        .args(args)
        .stdin(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}
