//! Windows：让猫咪窗口和特效层不随显示器缩放比例变化。
//!
//! 两块屏幕的缩放比例不同（例如 150% 和 100%）时，窗口跨过交界会收到 WM_DPICHANGED。
//! 以前 tao 会随之缩放、挪动窗口，WebView2 也换掉 devicePixelRatio，前端的坐标换算跟着变，
//! 窗口被送回另一块屏幕，又触发一次切换，猫就在两块屏幕之间来回闪。
//!
//! 现在两个窗口始终按同一个比例工作（启动时各显示器中最高的缩放比例）：
//! 窗口物理尺寸、网页的像素比、前端坐标的换算都不再随屏幕变化，这条反馈回路就断了。
//! 每块屏幕上猫咪该有多大，改由前端在它歇着时用缩放一次调好。

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};

use tauri::WebviewWindow;
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller3;
use windows_core::Interface;
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, GetWindowSubclass, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{WM_DPICHANGED, WM_NCDESTROY},
    },
};

/// 与截图隐藏用的子类（id 0）互不影响。
const GUARD_ID: usize = 0x4450_4901;

unsafe extern "system" fn ignore_dpi_change(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    id: usize,
    _data: usize,
) -> LRESULT {
    match message {
        // 视为已处理，不交给 tao：窗口留在原位，物理尺寸不变。
        WM_DPICHANGED => 0,
        WM_NCDESTROY => {
            RemoveWindowSubclass(hwnd, Some(ignore_dpi_change), id);
            DefSubclassProc(hwnd, message, wparam, lparam)
        }
        _ => DefSubclassProc(hwnd, message, wparam, lparam),
    }
}

fn hwnd(window: &WebviewWindow) -> Option<HWND> {
    window.hwnd().ok().map(|h| h.0 as HWND)
}

/// 必须在窗口所在的 UI 线程调用（Tauri 的 setup 就在这个线程上）。
pub fn hold_size(window: &WebviewWindow) -> bool {
    hwnd(window).is_some_and(install)
}

fn install(hwnd: HWND) -> bool {
    unsafe {
        let mut data = 0;
        GetWindowSubclass(hwnd, Some(ignore_dpi_change), GUARD_ID, &mut data) != 0
            || SetWindowSubclass(hwnd, Some(ignore_dpi_change), GUARD_ID, 0) != 0
    }
}

fn release_size(window: &WebviewWindow) {
    if let Some(hwnd) = hwnd(window) {
        unsafe { RemoveWindowSubclass(hwnd, Some(ignore_dpi_change), GUARD_ID) };
    }
}

/// 让网页的 devicePixelRatio 固定为 `scale`，不再跟着所在显示器变。
/// 需要在 UI 线程调用：那里 with_webview 会同步执行，才能拿到结果。
pub fn pin_page_scale(window: &WebviewWindow, scale: f64) -> bool {
    let (tx, rx) = mpsc::channel();
    // 万一回调没有同步执行，晚到的回调不能再改网页比例，以免和这里的判断不一致。
    let waiting = Arc::new(AtomicBool::new(true));
    let still_waiting = waiting.clone();
    let queued = window.with_webview(move |webview| {
        if !still_waiting.load(Ordering::SeqCst) {
            return;
        }
        let pinned = unsafe {
            match webview.controller().cast::<ICoreWebView2Controller3>() {
                Ok(controller) => {
                    let ok = controller.SetShouldDetectMonitorScaleChanges(false).is_ok()
                        && controller.SetRasterizationScale(scale).is_ok();
                    if !ok {
                        // 回到系统默认行为：网页比例继续跟随显示器。
                        let _ = controller.SetShouldDetectMonitorScaleChanges(true);
                    }
                    ok
                }
                Err(_) => false,
            }
        };
        let _ = tx.send(pinned);
    });
    let pinned = queued.is_ok() && rx.try_recv().unwrap_or(false);
    waiting.store(false, Ordering::SeqCst);
    pinned
}

/// 固定一个窗口的比例。失败时不留下半套设置，窗口照旧按显示器缩放。
pub fn pin(window: &WebviewWindow, scale: f64) -> bool {
    if !hold_size(window) {
        return false;
    }
    if pin_page_scale(window, scale) {
        return true;
    }
    release_size(window);
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows_sys::Win32::{
        Foundation::RECT,
        UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, GetWindowRect, SendMessageW, SetWindowPos, SWP_NOACTIVATE,
            SWP_NOZORDER, WS_POPUP,
        },
    };

    /// 模仿 tao：收到 WM_DPICHANGED 就把窗口挪到系统建议的位置和大小。
    unsafe extern "system" fn like_tao(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _id: usize,
        _data: usize,
    ) -> LRESULT {
        if message == WM_DPICHANGED {
            let r = &*(lparam as *const RECT);
            SetWindowPos(hwnd, std::ptr::null_mut(), r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
            return 0;
        }
        DefSubclassProc(hwnd, message, wparam, lparam)
    }

    unsafe fn rect(hwnd: HWND) -> (i32, i32, i32, i32) {
        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        assert_ne!(GetWindowRect(hwnd, &mut r), 0);
        (r.left, r.top, r.right - r.left, r.bottom - r.top)
    }

    #[test]
    fn dpi_change_no_longer_moves_or_resizes_the_window() {
        unsafe {
            let hwnd = CreateWindowExW(
                0,
                windows_sys::w!("STATIC"),
                std::ptr::null(),
                WS_POPUP,
                100,
                100,
                300,
                400,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null(),
            );
            assert!(!hwnd.is_null());
            assert_ne!(SetWindowSubclass(hwnd, Some(like_tao), 1, 0), 0);
            let suggested = RECT { left: 500, top: 500, right: 950, bottom: 1100 };
            let dpi = 144usize | (144usize << 16);

            // 没有拦截时，窗口会被挪走、放大：这正是来回闪烁的一半原因。
            SendMessageW(hwnd, WM_DPICHANGED, dpi, &suggested as *const RECT as LPARAM);
            assert_eq!(rect(hwnd), (500, 500, 450, 600));

            SetWindowPos(hwnd, std::ptr::null_mut(), 100, 100, 300, 400, SWP_NOZORDER | SWP_NOACTIVATE);
            assert!(install(hwnd));
            assert!(install(hwnd), "重复安装应当无害");
            SendMessageW(hwnd, WM_DPICHANGED, dpi, &suggested as *const RECT as LPARAM);
            assert_eq!(rect(hwnd), (100, 100, 300, 400));

            // 普通的移动和改尺寸照常生效。
            SetWindowPos(hwnd, std::ptr::null_mut(), 40, 60, 450, 600, SWP_NOZORDER | SWP_NOACTIVATE);
            assert_eq!(rect(hwnd), (40, 60, 450, 600));
            DestroyWindow(hwnd);
        }
    }
}
