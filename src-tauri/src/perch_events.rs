//! 只订阅脚下窗口所属线程的生命周期事件；快速隐藏再显示也算失去这次支撑。
use std::cell::Cell;
use std::ptr::{null, null_mut};
use std::time::Duration;
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetWindowThreadProcessId, MsgWaitForMultipleObjectsEx, PeekMessageW,
    TranslateMessage, CHILDID_SELF, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE,
    EVENT_SYSTEM_MINIMIZESTART, MSG, MWMO_INPUTAVAILABLE, OBJID_WINDOW, PM_REMOVE, QS_ALLINPUT,
    WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
};

// OUTOFCONTEXT 回调在订阅线程的消息循环中运行。只记下失效，下一份快照统一通知前端。
thread_local! {
    static TARGET: Cell<HWND> = const { Cell::new(null_mut()) };
    static LOST: Cell<bool> = const { Cell::new(false) };
}

unsafe extern "system" fn on_event(
    _: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    object: i32,
    child: i32,
    _: u32,
    _: u32,
) {
    if hwnd.is_null() || hwnd != TARGET.get() {
        return;
    }
    let window_itself = object == OBJID_WINDOW && child == CHILDID_SELF as i32;
    if event == EVENT_SYSTEM_MINIMIZESTART
        || (window_itself
            && matches!(
                event,
                EVENT_OBJECT_DESTROY | EVENT_OBJECT_HIDE | EVENT_OBJECT_CLOAKED
            ))
    {
        LOST.set(true);
    }
}

#[derive(Default)]
pub struct PerchEvents {
    hooks: Vec<HWINEVENTHOOK>,
}

impl PerchEvents {
    pub fn observe(&mut self, target: Option<i64>) {
        TARGET.set(null_mut());
        for hook in self.hooks.drain(..) {
            unsafe {
                UnhookWinEvent(hook);
            }
        }
        LOST.set(false);
        let Some(target) = target else { return };
        let hwnd = target as isize as HWND;
        let mut pid = 0;
        let tid = unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        if tid == 0 || pid == 0 {
            return;
        }
        TARGET.set(hwnd);
        for (first, last) in [
            (EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE),
            (EVENT_OBJECT_CLOAKED, EVENT_OBJECT_CLOAKED),
            (EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZESTART),
        ] {
            let hook = unsafe {
                SetWinEventHook(
                    first,
                    last,
                    null_mut(),
                    Some(on_event),
                    pid,
                    tid,
                    WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                )
            };
            if !hook.is_null() {
                self.hooks.push(hook);
            }
        }
    }

    pub fn lost(&self) -> bool {
        LOST.get()
    }

    pub fn wait(&self, period: Duration) {
        if self.hooks.is_empty() {
            std::thread::sleep(period);
            return;
        }
        unsafe {
            MsgWaitForMultipleObjectsEx(
                0,
                null(),
                period.as_millis() as u32,
                QS_ALLINPUT,
                MWMO_INPUTAVAILABLE,
            );
            let mut msg: MSG = std::mem::zeroed();
            while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}

impl Drop for PerchEvents {
    fn drop(&mut self) {
        self.observe(None);
    }
}
