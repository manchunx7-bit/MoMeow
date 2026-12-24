//! 让网页主动归还内存。
//!
//! WebView2 默认一直留着缓存和用不到的内存页。目标调到“低”后，它会丢掉可以重建的缓存，
//! 并把闲置的内存页交还给系统。页面状态和脚本都不受影响。
//!
//! · 特效层、菜单：收起时调低，显示时恢复正常。
//! · 猫的窗口：一直调低。它整天开着，画的东西却很少。实测连续打字时帧间隔与正常模式一致，
//!   只在系统回收那一刻有一次几十毫秒的停顿。

use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use windows_core::Interface;

/// 较旧的 WebView2 没有这个接口，什么都不做。
pub fn set_low(webview: &tauri::Webview, low: bool) {
    let _ = webview.with_webview(move |webview| unsafe {
        if let Ok(core) = webview.controller().CoreWebView2().and_then(|core| core.cast::<ICoreWebView2_19>()) {
            let _ = core.SetMemoryUsageTargetLevel(if low {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            });
        }
    });
}
