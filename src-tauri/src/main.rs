// 发布版不弹出控制台窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().skip(1).take(2).collect();
    // AI 客户端的钩子调用：读完事件立即退出，不启动界面。
    if args.first().map(String::as_str) == Some("--momeow-hook") {
        desk_pals_lib::hook_main(args.get(1).map(String::as_str));
        return;
    }
    desk_pals_lib::run()
}
