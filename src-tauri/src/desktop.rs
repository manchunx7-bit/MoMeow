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
    use super::{CaretPoint, WinInfo};
    use std::ffi::c_void;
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
        })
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
}

#[cfg(not(windows))]
mod imp {
    use super::{CaretPoint, WinInfo};
    pub fn foreground_caret() -> Option<CaretPoint> { None }
    pub fn window_info(_hwnd: i64) -> Option<WinInfo> {
        None
    }
    pub fn foreground_window() -> Result<Option<WinInfo>, ()> {
        Ok(None)
    }
}

pub use imp::{foreground_caret, foreground_window, window_info};

#[cfg(test)]
mod tests {
    /// `cargo test -- --nocapture` 打印当前前台窗口，用来人工核对坐标
    #[test]
    fn print_foreground_window() {
        println!("foreground = {:?}", super::foreground_window());
    }
}
