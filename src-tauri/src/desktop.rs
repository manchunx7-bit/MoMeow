//! 桌面窗口感知：给桌宠找"可以跳上去的窗口"。
//!
//! · `foreground_window()` 当前前台窗口（过滤掉桌面、任务栏、工具窗、自己）
//! · `window_info(hwnd)`   指定窗口的可见边框；关闭 / 最小化 / 隐藏时返回 None
//!
//! 只读取窗口的位置和状态，不读取窗口内容、标题或进程名。

use serde::Serialize;

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
pub struct WinInfo {
    /// 窗口句柄（JSON 里用数字传递）
    pub hwnd: i64,
    /// 可见边框，物理像素（不含 Win10/11 窗口四周不可见的缩放边框）
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub maximized: bool,
    #[serde(rename = "closeButton", skip_serializing_if = "Option::is_none")]
    pub close_button: Option<ButtonPoint>,
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
pub struct ButtonPoint {
    pub x: i32,
    pub y: i32,
}

/// 输入事件的临时位置，不包含文本或窗口标题。
#[derive(Serialize, Clone, Copy)]
pub struct CaretPoint {
    pub hwnd: i64,
    pub x: i32,
    pub y: i32,
}

#[cfg(windows)]
mod imp {
    use super::{ButtonPoint, CaretPoint, WinInfo};
    use std::ffi::c_void;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{HWND, RECT};
    use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindow,
        IsWindowVisible, IsZoomed,
    };

    /// 这些是桌面、任务栏、开始菜单等系统外壳窗口，不能当"窗口顶"站
    const SHELL_CLASSES: &[&str] = &[
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "NotifyIconOverflowWindow",
        "Windows.UI.Core.CoreWindow",
        "TopLevelWindowForOverflowXamlIsland",
        "XamlExplorerHostIslandWindow",
    ];

    fn class_name(hwnd: HWND) -> String {
        let mut buf = [0u16; 128];
        let n = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    fn is_own_process(hwnd: HWND) -> bool {
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        pid == unsafe { GetCurrentProcessId() }
    }

    fn is_cloaked(hwnd: HWND) -> bool {
        // 被 DWM "隐身" 的窗口：其他虚拟桌面上的窗口、挂起的 UWP 应用等
        let mut cloaked: u32 = 0;
        let hr = unsafe {
            DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED as u32, &mut cloaked as *mut u32 as *mut c_void, 4)
        };
        hr == 0 && cloaked != 0
    }

    #[cfg(target_pointer_width = "64")]
    fn is_tool_window(hwnd: HWND) -> bool {
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, GWL_EXSTYLE, WS_EX_TOOLWINDOW};
        let ex = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } as u32;
        ex & WS_EX_TOOLWINDOW != 0
    }
    #[cfg(not(target_pointer_width = "64"))]
    fn is_tool_window(_hwnd: HWND) -> bool {
        false
    }

    /// 可见边框：优先用 DWM 的 extended frame bounds，去掉不可见的缩放边
    fn frame_rect(hwnd: HWND) -> Option<RECT> {
        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        let hr = unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS as u32,
                &mut r as *mut RECT as *mut c_void,
                std::mem::size_of::<RECT>() as u32,
            )
        };
        if hr != 0 && unsafe { GetWindowRect(hwnd, &mut r) } == 0 {
            return None;
        }
        Some(r)
    }

    pub fn window_info(hwnd_raw: i64) -> Option<WinInfo> {
        let hwnd = hwnd_raw as isize as HWND;
        unsafe {
            if IsWindow(hwnd) == 0 || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
                return None;
            }
        }
        if is_cloaked(hwnd) {
            return None;
        }
        let r = frame_rect(hwnd)?;
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        if w <= 0 || h <= 0 {
            return None;
        }
        Some(WinInfo {
            hwnd: hwnd_raw,
            x: r.left,
            y: r.top,
            w,
            h,
            maximized: unsafe { IsZoomed(hwnd) } != 0,
            close_button: None,
        })
    }

    /// 只请求标题栏元素的屏幕矩形。自绘标题栏或超时由前端按边框估算。
    fn close_insets(w: WinInfo) -> Option<(i32, i32)> {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SendMessageTimeoutW, SMTO_ABORTIFHUNG, SMTO_ERRORONEXIT, TITLEBARINFOEX, WM_GETTITLEBARINFOEX,
        };
        let mut bar: TITLEBARINFOEX = unsafe { std::mem::zeroed() };
        bar.cbSize = std::mem::size_of::<TITLEBARINFOEX>() as u32;
        let ok = unsafe {
            SendMessageTimeoutW(w.hwnd as isize as HWND, WM_GETTITLEBARINFOEX, 0,
                &mut bar as *mut _ as isize, SMTO_ABORTIFHUNG | SMTO_ERRORONEXIT, 12, std::ptr::null_mut())
        };
        const HIDDEN_OR_DISABLED: u32 = 0x0001 | 0x8000 | 0x10000; // unavailable, invisible, offscreen
        if ok == 0 { return None; }
        // 不依赖 TITLEBARINFOEX 的子项编号。系统主题、帮助按钮和自绘标题栏会改变可见项组合，
        // 关闭键稳定地是标题栏里最靠右的可见控件。
        let mut best = None;
        for i in 1..=5 {
            let r = bar.rgrect[i];
            if bar.rgstate[i] & HIDDEN_OR_DISABLED != 0 || r.left >= r.right || r.top >= r.bottom { continue; }
            if r.right <= bar.rcTitleBar.left || r.left < bar.rcTitleBar.left { continue; }
            if r.left < w.x || r.right > w.x + w.w + 16 || r.top < w.y - 8 || r.bottom > w.y + w.h / 3 { continue; }
            if best.map_or(true, |b: windows_sys::Win32::Foundation::RECT| r.right > b.right) { best = Some(r); }
        }
        let r = best?;
        let x = (i64::from(r.left) + i64::from(r.right)) / 2;
        let y = (i64::from(r.top) + i64::from(r.bottom)) / 2;
        let right = i64::from(w.x) + i64::from(w.w) - x;
        let top = y - i64::from(w.y);
        if right <= 0 || right > i64::from(w.w / 3) || top <= 0 || top > i64::from(w.h / 3) { return None; }
        Some((right as i32, top as i32))
    }

    /// 普通轮询仍只取边框。拖动期间复用相对右上角的偏移，不逐帧发跨进程消息。
    #[derive(Default)]
    pub struct CaptionCache {
        hwnd: i64,
        expires: Option<Instant>,
        insets: Option<(i32, i32)>,
    }

    impl CaptionCache {
        pub fn locate(&mut self, mut w: WinInfo, now: Instant) -> WinInfo {
            if w.maximized { return w; }
            if self.hwnd != w.hwnd || !self.expires.is_some_and(|expiry| now < expiry) {
                self.hwnd = w.hwnd;
                self.expires = Some(now + Duration::from_secs(2));
                self.insets = close_insets(w);
            }
            w.close_button = self.insets.map(|(right, top)| ButtonPoint {
                x: w.x + w.w - right,
                y: w.y + top,
            });
            w
        }
    }

    /// 仅在按键时查询系统的插入光标。自绘编辑器可返回 None。
    pub fn foreground_caret() -> Option<CaretPoint> {
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::Graphics::Gdi::ClientToScreen;
        use windows_sys::Win32::UI::HiDpi::{
            GetWindowDpiAwarenessContext, LogicalToPhysicalPointForPerMonitorDPI, SetThreadDpiAwarenessContext,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetAncestor, GetGUIThreadInfo, GA_ROOT, GUITHREADINFO};

        unsafe {
            let mut info: GUITHREADINFO = std::mem::zeroed();
            info.cbSize = std::mem::size_of::<GUITHREADINFO>() as u32;
            if GetGUIThreadInfo(0, &mut info) == 0 || info.hwndCaret.is_null() || info.hwndActive.is_null() {
                return None;
            }
            let owner = info.hwndCaret;
            let r = info.rcCaret;
            if r.bottom <= r.top || GetAncestor(owner, GA_ROOT) != info.hwndActive {
                return None;
            }
            let mut point = POINT { x: r.left, y: r.top.saturating_add(r.bottom.saturating_sub(r.top) / 2) };
            // rcCaret 以编辑器的 DPI 为准，先在它的坐标系转到屏幕，再交给桌宠换算逻辑像素。
            let previous = SetThreadDpiAwarenessContext(GetWindowDpiAwarenessContext(owner));
            if previous.is_null() {
                return None;
            }
            let mapped = ClientToScreen(owner, &mut point) != 0;
            SetThreadDpiAwarenessContext(previous);
            if !mapped || LogicalToPhysicalPointForPerMonitorDPI(owner, &mut point) == 0 || GetForegroundWindow() != info.hwndActive {
                return None;
            }
            Some(CaretPoint { hwnd: info.hwndActive as isize as i64, x: point.x, y: point.y })
        }
    }

    /// 当前前台窗口；如果前台是自己（比如刚点了猫），返回 Err 让调用方沿用上一次的结果
    pub fn foreground_window() -> Result<Option<WinInfo>, ()> {
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_null() {
            return Ok(None);
        }
        if is_own_process(hwnd) {
            return Err(());
        }
        let class = class_name(hwnd);
        if SHELL_CLASSES.iter().any(|c| *c == class) || is_tool_window(hwnd) {
            return Ok(None);
        }
        let info = window_info(hwnd as isize as i64);
        // 太小的窗口（对话框、提示框）站不下
        Ok(info.filter(|i| i.w >= 240 && i.h >= 120))
    }

    /// 检测宠物所在的显示器上是否正运行全屏视频（B 站 / YouTube / 播放器）或全屏/无边框游戏。
    /// 普通最大化窗口（保留标题栏）不会误判为全屏。
    pub fn is_fullscreen_at(pet_x: i32, pet_y: i32) -> bool {
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::Graphics::Gdi::{
            GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
        };
        use windows_sys::Win32::UI::Shell::{
            SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowLongW, GWL_STYLE, WS_CAPTION};

        let mut qns = 0i32;
        let quns_ok = unsafe { SHQueryUserNotificationState(&mut qns) } == 0;
        if quns_ok && (qns == QUNS_RUNNING_D3D_FULL_SCREEN || qns == QUNS_PRESENTATION_MODE) {
            return true;
        }

        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_null() || is_own_process(hwnd) {
            return false;
        }
        unsafe {
            if IsWindow(hwnd) == 0 || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
                return false;
            }
        }
        if is_cloaked(hwnd) {
            return false;
        }
        let class = class_name(hwnd);
        if SHELL_CLASSES.iter().any(|c| *c == class) {
            return false;
        }

        let mut wr = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        if unsafe { GetWindowRect(hwnd, &mut wr) } == 0 {
            return false;
        }
        let fg_mon = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
        if fg_mon.is_null() {
            return false;
        }
        let mut mi: MONITORINFO = unsafe { std::mem::zeroed() };
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if unsafe { GetMonitorInfoW(fg_mon, &mut mi) } == 0 {
            return false;
        }
        let mr = mi.rcMonitor;
        if wr.left > mr.left || wr.top > mr.top || wr.right < mr.right || wr.bottom < mr.bottom {
            return false;
        }

        let pet_mon = unsafe { MonitorFromPoint(POINT { x: pet_x, y: pet_y }, MONITOR_DEFAULTTONEAREST) };
        if !pet_mon.is_null() && pet_mon != fg_mon {
            return false;
        }

        let style = unsafe { GetWindowLongW(hwnd, GWL_STYLE) } as u32;
        let normal_maximized = unsafe { IsZoomed(hwnd) } != 0 && (style & WS_CAPTION) == WS_CAPTION;
        (quns_ok && qns == QUNS_BUSY) || !normal_maximized
    }
}

#[cfg(target_os = "macos")]
mod imp {
    use super::{CaretPoint, WinInfo};
    pub fn foreground_caret() -> Option<CaretPoint> {
        None
    }
    pub fn window_info(hwnd: i64) -> Option<WinInfo> {
        crate::macos::window_info(hwnd, crate::main_scale())
    }
    pub fn foreground_window() -> Result<Option<WinInfo>, ()> {
        crate::macos::foreground_window(crate::main_scale())
    }
    pub fn is_fullscreen_at(pet_x: i32, pet_y: i32) -> bool {
        let s = crate::main_scale();
        crate::macos::is_fullscreen_at(pet_x as f64 / s, pet_y as f64 / s)
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod imp {
    use super::{CaretPoint, WinInfo};
    pub fn foreground_caret() -> Option<CaretPoint> { None }
    pub fn window_info(_hwnd: i64) -> Option<WinInfo> {
        None
    }
    pub fn foreground_window() -> Result<Option<WinInfo>, ()> {
        Ok(None)
    }
    pub fn is_fullscreen_at(_pet_x: i32, _pet_y: i32) -> bool {
        false
    }
}

#[cfg(windows)]
pub use imp::CaptionCache;
pub use imp::{foreground_caret, foreground_window, is_fullscreen_at, window_info};

#[cfg(test)]
mod tests {
    /// `cargo test -- --nocapture` 打印当前前台窗口，用来人工核对坐标
    #[test]
    fn print_foreground_window() {
        println!("foreground = {:?}", super::foreground_window());
    }
}
