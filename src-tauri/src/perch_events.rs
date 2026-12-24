//! 订阅脚下窗口所属线程的生命周期事件（快速隐藏再显示也算失去这次支撑），以及前台窗口的切换。
use std::cell::Cell;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::System::Threading::GetCurrentThreadId;
use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetWindowThreadProcessId, MsgWaitForMultipleObjectsEx, PeekMessageW,
    TranslateMessage, CHILDID_SELF, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE,
    EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZESTART, MSG, MWMO_INPUTAVAILABLE, OBJID_WINDOW,
    PM_REMOVE, PostThreadMessageW, QS_ALLINPUT, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS, WM_NULL,
};

// OUTOFCONTEXT 回调在订阅线程的消息循环中运行。只记下失效，下一份快照统一通知前端。
thread_local! {
    static TARGET: Cell<HWND> = const { Cell::new(null_mut()) };
    static LOST: Cell<bool> = const { Cell::new(false) };
    static FOREGROUND: Cell<bool> = const { Cell::new(false) };
}

/// 正在 `wait` 的观察线程；0 表示还没开始。
static WAITER: AtomicU32 = AtomicU32::new(0);

/// 换了落脚窗口或需要刷新时叫醒观察线程，不等它这一轮睡满。
pub fn wake() {
    let thread = WAITER.load(Ordering::Acquire);
    if thread != 0 {
        unsafe { PostThreadMessageW(thread, WM_NULL, 0, 0) };
    }
}

unsafe extern "system" fn on_foreground(_: HWINEVENTHOOK, _: u32, _: HWND, _: i32, _: i32, _: u32, _: u32) {
    FOREGROUND.set(true);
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
    foreground: Option<HWINEVENTHOOK>,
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

    /// 猫看得见时才订阅前台切换；订阅失败时仍有定时扫描兜底。
    pub fn follow_foreground(&mut self, on: bool) {
        if !on {
            if let Some(hook) = self.foreground.take() {
                unsafe { UnhookWinEvent(hook) };
            }
        } else if self.foreground.is_none() {
            let hook = unsafe {
                SetWinEventHook(
                    EVENT_SYSTEM_FOREGROUND,
                    EVENT_SYSTEM_FOREGROUND,
                    null_mut(),
                    Some(on_foreground),
                    0,
                    0,
                    WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                )
            };
            self.foreground = (!hook.is_null()).then_some(hook);
        }
    }

    /// 上次询问之后前台窗口是否换过。
    pub fn take_foreground_changed(&self) -> bool {
        FOREGROUND.take()
    }

    pub fn wait(&self, period: Duration) {
        unsafe {
            WAITER.store(GetCurrentThreadId(), Ordering::Release);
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
        self.follow_foreground(false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;
    use std::time::Instant;
    use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, GetForegroundWindow, PostMessageW, SetForegroundWindow, WM_CLOSE};

    /// `cargo test -- --ignored --nocapture` 真的开一扇小窗再关掉，量系统事件多久送到。需要登录着的桌面。
    #[test]
    #[ignore]
    fn closing_a_window_wakes_the_watcher_at_once() {
        let title = "momeow-close-latency";
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; \
             $f.Text = '{title}'; $f.Add_Shown({{ $f.Activate() }}); [void]$f.ShowDialog()"
        );
        let mut child = Command::new("powershell").args(["-NoProfile", "-Command", &script]).spawn().unwrap();
        let wide: Vec<u16> = title.encode_utf16().chain([0]).collect();
        let opened = Instant::now();
        let mut hwnd: HWND = null_mut();
        while hwnd.is_null() && opened.elapsed() < Duration::from_secs(15) {
            std::thread::sleep(Duration::from_millis(50));
            hwnd = unsafe { FindWindowW(null(), wide.as_ptr()) };
        }
        assert!(!hwnd.is_null());
        std::thread::sleep(Duration::from_millis(800));
        // 系统可能不让后台进程抢前台，这时只量窗口消失的事件。
        let was_foreground = unsafe { SetForegroundWindow(hwnd); GetForegroundWindow() } == hwnd;

        let mut events = PerchEvents::default();
        events.observe(Some(hwnd as isize as i64));
        events.follow_foreground(true);
        events.wait(Duration::from_millis(300));
        events.take_foreground_changed();

        let closed = Instant::now();
        unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) };
        let (mut lost, mut switched) = (None, None);
        while closed.elapsed() < Duration::from_secs(2) && (lost.is_none() || (was_foreground && switched.is_none())) {
            events.wait(Duration::from_millis(250));
            if events.lost() { lost.get_or_insert(closed.elapsed()); }
            if events.take_foreground_changed() { switched.get_or_insert(closed.elapsed()); }
        }
        let _ = child.wait();
        println!("lost = {lost:?}, foreground switched = {switched:?} (was foreground: {was_foreground})");
        assert!(lost.unwrap() < Duration::from_millis(200));
        assert!(!was_foreground || switched.unwrap() < Duration::from_millis(200));
    }
}
