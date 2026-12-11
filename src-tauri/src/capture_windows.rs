//! Windows clears a window's display affinity when WS_EX_LAYERED is stripped.
//! Tao normally strips that style when the cat switches out of click-through.

use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, GetWindowSubclass, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{
            GetWindowDisplayAffinity, SetWindowDisplayAffinity, GWL_EXSTYLE, STYLESTRUCT,
            WDA_EXCLUDEFROMCAPTURE, WDA_NONE, WM_STYLECHANGING, WS_EX_LAYERED,
        },
    },
};

unsafe extern "system" fn preserve_layered_style(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    if message == WM_STYLECHANGING && wparam as i32 == GWL_EXSTYLE {
        // WM_STYLECHANGING supplies a writable STYLESTRUCT that lives until we return.
        let styles = &mut *(lparam as *mut STYLESTRUCT);
        if styles.styleOld & WS_EX_LAYERED != 0 && styles.styleNew & WS_EX_LAYERED == 0 {
            let mut affinity = WDA_NONE;
            if GetWindowDisplayAffinity(hwnd, &mut affinity) != 0
                && affinity == WDA_EXCLUDEFROMCAPTURE
            {
                styles.styleNew |= WS_EX_LAYERED;
            }
        }
    }
    DefSubclassProc(hwnd, message, wparam, lparam)
}

pub fn set_excluded(hwnd: HWND, enabled: bool) -> Result<(), String> {
    let affinity = if enabled {
        WDA_EXCLUDEFROMCAPTURE
    } else {
        WDA_NONE
    };
    unsafe {
        let mut data = 0;
        let install =
            enabled && GetWindowSubclass(hwnd, Some(preserve_layered_style), 0, &mut data) == 0;
        if install && SetWindowSubclass(hwnd, Some(preserve_layered_style), 0, 0) == 0 {
            return Err("无法为猫咪窗口启用截图隐藏".into());
        }
        // Tao ignores this API's return value; propagate failure before the UI saves the preference.
        if SetWindowDisplayAffinity(hwnd, affinity) == 0 {
            let error = std::io::Error::last_os_error();
            if install {
                RemoveWindowSubclass(hwnd, Some(preserve_layered_style), 0);
            }
            return Err(error.to_string());
        }
        if !enabled {
            RemoveWindowSubclass(hwnd, Some(preserve_layered_style), 0);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, GetWindowLongW, SetWindowLongW, WS_EX_TRANSPARENT, WS_POPUP,
    };

    #[test]
    fn exclusion_survives_switching_click_through() {
        if windows_version::OsVersion::current().build < 19041 {
            return;
        }
        // A hidden top-level window on this test's thread, independent of the running pet.
        unsafe {
            let hwnd = CreateWindowExW(
                0,
                windows_sys::w!("STATIC"),
                std::ptr::null(),
                WS_POPUP,
                0,
                0,
                20,
                20,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null(),
            );
            assert!(!hwnd.is_null());
            for enabled in [true, false] {
                set_excluded(hwnd, enabled).unwrap();
                for click_through in [true, false] {
                    // These are the same two style bits Tao toggles on the pet and overlay.
                    let flags = if click_through {
                        WS_EX_LAYERED | WS_EX_TRANSPARENT
                    } else {
                        0
                    };
                    SetWindowLongW(hwnd, GWL_EXSTYLE, flags as i32);
                    let actual = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
                    assert_eq!(actual & WS_EX_TRANSPARENT != 0, click_through);
                    assert_eq!(actual & WS_EX_LAYERED != 0, enabled || click_through);
                    let mut affinity = WDA_NONE;
                    assert_ne!(GetWindowDisplayAffinity(hwnd, &mut affinity), 0);
                    assert_eq!(
                        affinity,
                        if enabled {
                            WDA_EXCLUDEFROMCAPTURE
                        } else {
                            WDA_NONE
                        }
                    );
                }
            }
            DestroyWindow(hwnd);
        }
    }
}
