//! macOS 原生窗口与输入感知（纯 CoreGraphics / CoreFoundation / ApplicationServices FFI）。
//!
//! · `cursor_location` / `left_button_down` / `right_button_down` / `seconds_since_last_input`
//!   均基于 CGEvent，无需"辅助功能"权限即可读取全局光标和闲置时长。
//! · `foreground_window` / `window_info` 基于 `CGWindowListCopyWindowInfo`（只读窗口几何与图层，
//!   不请求屏幕录制权限也不读取窗口标题/内容）。

use std::ffi::c_void;

use crate::desktop::WinInfo;

type CFTypeRef = *const c_void;
type CFArrayRef = *const c_void;
type CFDictionaryRef = *const c_void;
type CFStringRef = *const c_void;
type CFNumberRef = *const c_void;
type CFBooleanRef = *const c_void;
type CGEventRef = *const c_void;
type CGEventSourceRef = *const c_void;
type CGDirectDisplayID = u32;
type CGWindowID = u32;
type CGWindowListOption = u32;
type CGError = i32;
type CGEventSourceStateID = i32;
type CGMouseButton = u32;
type CGEventType = u32;
type CFIndex = isize;

const K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE: CGEventSourceStateID = 0;
const K_CG_MOUSE_BUTTON_LEFT: CGMouseButton = 0;
const K_CG_MOUSE_BUTTON_RIGHT: CGMouseButton = 1;
const K_CG_ANY_INPUT_EVENT_TYPE: CGEventType = u32::MAX;

const K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY: CGWindowListOption = 1 << 0;
const K_CG_WINDOW_LIST_OPTION_INCLUDING_WINDOW: CGWindowListOption = 1 << 3;
const K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS: CGWindowListOption = 1 << 4;

const K_CF_NUMBER_SINT64_TYPE: CFIndex = 4;
const K_CF_NUMBER_FLOAT64_TYPE: CFIndex = 6;

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct CGPoint {
    x: f64,
    y: f64,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct CGSize {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct CGRect {
    origin: CGPoint,
    size: CGSize,
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    static kCGWindowNumber: CFStringRef;
    static kCGWindowOwnerPID: CFStringRef;
    static kCGWindowLayer: CFStringRef;
    static kCGWindowBounds: CFStringRef;
    static kCGWindowAlpha: CFStringRef;
    static kCGWindowIsOnscreen: CFStringRef;

    fn CGEventCreate(source: CGEventSourceRef) -> CGEventRef;
    fn CGEventGetLocation(event: CGEventRef) -> CGPoint;
    fn CGEventSourceButtonState(state_id: CGEventSourceStateID, button: CGMouseButton) -> u8;
    fn CGEventSourceSecondsSinceLastEventType(
        state_id: CGEventSourceStateID,
        event_type: CGEventType,
    ) -> f64;
    fn CGWarpMouseCursorPosition(new_cursor_position: CGPoint) -> CGError;

    fn CGWindowListCopyWindowInfo(
        option: CGWindowListOption,
        relative_to_window: CGWindowID,
    ) -> CFArrayRef;
    fn CGRectMakeWithDictionaryRepresentation(dict: CFDictionaryRef, rect: *mut CGRect) -> u8;

    fn CGMainDisplayID() -> CGDirectDisplayID;
    fn CGDisplayBounds(display: CGDirectDisplayID) -> CGRect;
    fn CGGetDisplaysWithPoint(
        point: CGPoint,
        max_displays: u32,
        displays: *mut CGDirectDisplayID,
        matching_display_count: *mut u32,
    ) -> CGError;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFArrayGetCount(the_array: CFArrayRef) -> CFIndex;
    fn CFArrayGetValueAtIndex(the_array: CFArrayRef, idx: CFIndex) -> *const c_void;
    fn CFDictionaryGetValue(the_dict: CFDictionaryRef, key: *const c_void) -> *const c_void;
    fn CFNumberGetValue(
        number: CFNumberRef,
        the_type: CFIndex,
        value_ptr: *mut c_void,
    ) -> u8;
    fn CFBooleanGetValue(boolean: CFBooleanRef) -> u8;
    fn CFRelease(cf: CFTypeRef);
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> u8;
}

struct CfGuard(CFTypeRef);

impl Drop for CfGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { CFRelease(self.0) };
        }
    }
}

/// 当前光标位置（逻辑坐标，主屏左上角为原点，向下为正）。无需辅助功能权限。
pub fn cursor_location() -> (f64, f64) {
    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if event.is_null() {
            return (0.0, 0.0);
        }
        let _guard = CfGuard(event);
        let p = CGEventGetLocation(event);
        (p.x, p.y)
    }
}

pub fn left_button_down() -> bool {
    unsafe {
        CGEventSourceButtonState(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE,
            K_CG_MOUSE_BUTTON_LEFT,
        ) != 0
    }
}

pub fn right_button_down() -> bool {
    unsafe {
        CGEventSourceButtonState(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE,
            K_CG_MOUSE_BUTTON_RIGHT,
        ) != 0
    }
}

pub fn seconds_since_last_input() -> f64 {
    unsafe {
        CGEventSourceSecondsSinceLastEventType(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE,
            K_CG_ANY_INPUT_EVENT_TYPE,
        )
    }
}

pub fn is_accessibility_trusted() -> bool {
    unsafe { AXIsProcessTrusted() != 0 }
}

pub fn warp_cursor(x: f64, y: f64) -> bool {
    unsafe { CGWarpMouseCursorPosition(CGPoint { x, y }) == 0 }
}

unsafe fn dict_i64(dict: CFDictionaryRef, key: CFStringRef) -> Option<i64> {
    let val = CFDictionaryGetValue(dict, key);
    if val.is_null() {
        return None;
    }
    let mut out = 0i64;
    (CFNumberGetValue(val, K_CF_NUMBER_SINT64_TYPE, &mut out as *mut i64 as *mut c_void) != 0)
        .then_some(out)
}

unsafe fn dict_f64(dict: CFDictionaryRef, key: CFStringRef) -> Option<f64> {
    let val = CFDictionaryGetValue(dict, key);
    if val.is_null() {
        return None;
    }
    let mut out = 0f64;
    (CFNumberGetValue(
        val,
        K_CF_NUMBER_FLOAT64_TYPE,
        &mut out as *mut f64 as *mut c_void,
    ) != 0)
        .then_some(out)
}

unsafe fn dict_bool(dict: CFDictionaryRef, key: CFStringRef) -> Option<bool> {
    let val = CFDictionaryGetValue(dict, key);
    if val.is_null() {
        return None;
    }
    Some(CFBooleanGetValue(val) != 0)
}

unsafe fn dict_rect(dict: CFDictionaryRef, key: CFStringRef) -> Option<CGRect> {
    let val = CFDictionaryGetValue(dict, key);
    if val.is_null() {
        return None;
    }
    let mut rect = CGRect::default();
    (CGRectMakeWithDictionaryRepresentation(val, &mut rect) != 0).then_some(rect)
}

fn display_bounds_at(cx: f64, cy: f64) -> CGRect {
    unsafe {
        let mut display: CGDirectDisplayID = 0;
        let mut count: u32 = 0;
        let err = CGGetDisplaysWithPoint(CGPoint { x: cx, y: cy }, 1, &mut display, &mut count);
        let id = if err == 0 && count > 0 {
            display
        } else {
            CGMainDisplayID()
        };
        CGDisplayBounds(id)
    }
}

unsafe fn parse_window(dict: CFDictionaryRef, scale: f64) -> Option<(i64, WinInfo)> {
    if dict.is_null() {
        return None;
    }
    if dict_i64(dict, kCGWindowLayer)? != 0 {
        return None;
    }
    if dict_f64(dict, kCGWindowAlpha).unwrap_or(1.0) <= 0.01 {
        return None;
    }
    if dict_bool(dict, kCGWindowIsOnscreen) == Some(false) {
        return None;
    }
    let wid = dict_i64(dict, kCGWindowNumber)?;
    let pid = dict_i64(dict, kCGWindowOwnerPID)?;
    let rect = dict_rect(dict, kCGWindowBounds)?;
    if rect.size.width <= 0.0 || rect.size.height <= 0.0 {
        return None;
    }

    let screen = display_bounds_at(
        rect.origin.x + rect.size.width * 0.5,
        rect.origin.y + rect.size.height * 0.5,
    );
    let maximized = screen.size.width > 0.0
        && screen.size.height > 0.0
        && rect.size.width >= screen.size.width - 4.0
        && rect.size.height >= screen.size.height - 40.0;

    let info = WinInfo {
        hwnd: wid,
        x: (rect.origin.x * scale).round() as i32,
        y: (rect.origin.y * scale).round() as i32,
        w: (rect.size.width * scale).round() as i32,
        h: (rect.size.height * scale).round() as i32,
        maximized,
        close_button: None,
    };
    Some((pid, info))
}

/// 查询指定窗口 ID 的可见边框（按 `scale` 换算到主窗口坐标系）。
pub fn window_info(wid: i64, scale: f64) -> Option<WinInfo> {
    let Ok(wid_u32) = u32::try_from(wid) else {
        return None;
    };
    unsafe {
        let list = CGWindowListCopyWindowInfo(
            K_CG_WINDOW_LIST_OPTION_INCLUDING_WINDOW | K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY,
            wid_u32,
        );
        if list.is_null() {
            return None;
        }
        let _guard = CfGuard(list);
        let count = CFArrayGetCount(list);
        for i in 0..count {
            let dict = CFArrayGetValueAtIndex(list, i);
            if let Some((_, info)) = parse_window(dict, scale) {
                if info.hwnd == wid {
                    return Some(info);
                }
            }
        }
        None
    }
}

/// 最靠前的普通可见应用窗口；若当前最靠前的是自己进程，返回 Err(()) 让调用方沿用上一次结果。
pub fn foreground_window(scale: f64) -> Result<Option<WinInfo>, ()> {
    let own_pid = std::process::id() as i64;
    unsafe {
        let list = CGWindowListCopyWindowInfo(
            K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY | K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS,
            0,
        );
        if list.is_null() {
            return Ok(None);
        }
        let _guard = CfGuard(list);
        let count = CFArrayGetCount(list);
        for i in 0..count {
            let dict = CFArrayGetValueAtIndex(list, i);
            let Some((pid, info)) = parse_window(dict, scale) else {
                continue;
            };
            if pid == own_pid {
                return Err(());
            }
            if info.w as f64 >= 240.0 * scale && info.h as f64 >= 120.0 * scale {
                return Ok(Some(info));
            }
        }
        Ok(None)
    }
}

/// 检测宠物所在显示器上是否有其他应用正在全屏铺满整块屏幕（全屏看视频或全屏游戏）。
pub fn is_fullscreen_at(pet_x: f64, pet_y: f64) -> bool {
    let screen = display_bounds_at(pet_x, pet_y);
    if screen.size.width <= 0.0 || screen.size.height <= 0.0 {
        return false;
    }
    let own_pid = std::process::id() as i64;
    unsafe {
        let list = CGWindowListCopyWindowInfo(
            K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY | K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS,
            0,
        );
        if list.is_null() {
            return false;
        }
        let _guard = CfGuard(list);
        let count = CFArrayGetCount(list);
        for i in 0..count {
            let dict = CFArrayGetValueAtIndex(list, i);
            if dict.is_null() {
                continue;
            }
            if dict_i64(dict, kCGWindowLayer) != Some(0) {
                continue;
            }
            if dict_f64(dict, kCGWindowAlpha).unwrap_or(1.0) <= 0.01 {
                continue;
            }
            if dict_bool(dict, kCGWindowIsOnscreen) == Some(false) {
                continue;
            }
            if dict_i64(dict, kCGWindowOwnerPID) == Some(own_pid) {
                continue;
            }
            let Some(rect) = dict_rect(dict, kCGWindowBounds) else {
                continue;
            };
            if rect.origin.x <= screen.origin.x + 2.0
                && rect.origin.y <= screen.origin.y + 2.0
                && rect.origin.x + rect.size.width >= screen.origin.x + screen.size.width - 2.0
                && rect.origin.y + rect.size.height >= screen.origin.y + screen.size.height - 2.0
            {
                return true;
            }
        }
        false
    }
}
