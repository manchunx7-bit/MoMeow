//! 「AI 陪写代码」：让本机 AI 编程助手在开始干活、等你批准、干完时通知摸喵。
//!
//! 启用时只在用户确认后，往对应客户端的钩子配置里追加一组调用
//! `MoMeow --momeow-hook <client>` 的条目；停用时只删除带这个标记的条目。
//! 仅在本机解析输入，事件文件只保留元数据、命令类别和结果。

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::{
    collections::BTreeMap,
    env, fs,
    io::{self, ErrorKind, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// 钩子命令里的标记。停用和升级时凭它认出摸喵自己加的条目。
pub const HOOK_FLAG: &str = "--momeow-hook";
const EVENTS: &str = "events.jsonl";
const ROTATE_BYTES: u64 = 512 * 1024;
const MAX_STDIN: u64 = 4 * 1024 * 1024;
const MAX_CONFIG: u64 = 4 * 1024 * 1024;
const READ_CHUNK: u64 = 64 * 1024;

#[derive(Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Client {
    Claude,
    Codex,
    Workbuddy,
}

const CLIENTS: [Client; 3] = [Client::Claude, Client::Codex, Client::Workbuddy];

impl Client {
    fn id(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
            Self::Workbuddy => "workbuddy",
        }
    }

    fn parse(id: &str) -> Option<Self> {
        CLIENTS.into_iter().find(|c| c.id() == id)
    }

    fn config_dir(self, home: &Path) -> PathBuf {
        let (var, dir) = match self {
            Self::Claude => ("CLAUDE_CONFIG_DIR", ".claude"),
            Self::Codex => ("CODEX_HOME", ".codex"),
            Self::Workbuddy => ("WORKBUDDY_HOME", ".workbuddy"),
        };
        if cfg!(test) {
            return home.join(dir);
        }
        env::var_os(var)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| home.join(dir))
    }

    /// Codex 的钩子单独放在 hooks.json；另外两家写在 settings.json 的 hooks 字段里。
    fn config_file(self, home: &Path) -> PathBuf {
        let name = if self == Self::Codex { "hooks.json" } else { "settings.json" };
        self.config_dir(home).join(name)
    }

    fn events(self) -> &'static [&'static str] {
        match self {
            // Codex 没有 Notification 和 PostToolUseFailure：需要批准走 PermissionRequest，
            // 命令失败仍走 PostToolUse，退出码写在给模型看的输出文本里。
            Self::Codex => &[
                "UserPromptSubmit",
                "PreToolUse",
                "PostToolUse",
                "PermissionRequest",
                "Stop",
                "SubagentStart",
                "SubagentStop",
                "PreCompact",
            ],
            Self::Claude | Self::Workbuddy => &[
                "UserPromptSubmit",
                "PreToolUse",
                "PostToolUse",
                "PostToolUseFailure",
                "PermissionRequest",
                "Notification",
                "Stop",
                "SubagentStart",
                "SubagentStop",
                "PreCompact",
            ],
        }
    }
}

fn user_home() -> Result<PathBuf, String> {
    let key = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    env::var_os(key)
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or_else(|| "找不到当前用户的主目录。".to_string())
}

fn agent_dir(home: &Path) -> PathBuf {
    home.join(".momeow").join("agent")
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

// ———————————————————— 钩子进程 ————————————————————

/// 由 AI 客户端调用：读 stdin 里的事件，追加一行到事件文件后立即退出。
/// 绝不向 stdout 写任何东西（部分客户端会把输出当作上下文或决策），任何错误都静默吞掉。
pub fn hook_main(client: Option<&str>) {
    let _ = run_hook(client);
}

fn run_hook(client: Option<&str>) -> Option<()> {
    let client = Client::parse(client?)?;
    let dir = agent_dir(&user_home().ok()?);
    // 已打开的客户端可能缓存了旧钩子。停用后不再接收它们的事件。
    if !dir.is_dir() || dir.join(format!("{}.disabled", client.id())).exists() {
        return None;
    }
    let mut raw = Vec::new();
    io::stdin().take(MAX_STDIN).read_to_end(&mut raw).ok()?;
    let input: Value = serde_json::from_str(&decode(&raw)).ok()?;
    let event = record(client, &input, foreground_window())?;
    append(&dir, &event).ok()
}

/// 只挑出猫需要的字段。字符串都截短，且只保留 ASCII，避免把路径、提示词写进磁盘。
fn record(client: Client, input: &Value, hwnd: Option<i64>) -> Option<Value> {
    let text = |key: &str, max: usize| {
        input
            .get(key)
            .and_then(Value::as_str)
            .map(|s| s.chars().filter(|c| c.is_ascii_graphic()).take(max).collect::<String>())
            .filter(|s| !s.is_empty())
    };
    let event = text("hook_event_name", 40).or_else(|| text("hookEventName", 40))?;
    if !client.events().contains(&event.as_str()) && event != "SessionEnd" {
        return None;
    }
    let mut out = Map::new();
    out.insert("t".into(), json!(now_ms()));
    out.insert("c".into(), json!(client.id()));
    out.insert("e".into(), json!(event));
    if let Some(s) = text("session_id", 80).or_else(|| text("sessionId", 80)) {
        out.insert("s".into(), json!(s));
    }
    if let Some(id) = text("tool_use_id", 128).or_else(|| text("toolUseId", 128)).or_else(|| text("call_id", 128)) {
        out.insert("id".into(), json!(id));
    }
    if let Some(tool) = text("tool_name", 60).or_else(|| text("toolName", 60)) {
        let kind = tool_kind(&tool);
        out.insert("k".into(), json!(kind));
        out.insert("tool".into(), json!(tool));
        // 命令只在这里当场归类，原文不落盘。
        let args = input.get("tool_input").unwrap_or(&input["toolInput"]);
        let command = args["command"].as_str().or_else(|| args["cmd"].as_str()).filter(|_| kind == "shell");
        if let Some(class) = command.and_then(command_class) {
            out.insert("x".into(), json!(class));
        }
        if kind == "shell" {
            if let Some(ok) = outcome(&event, input) {
                out.insert("ok".into(), json!(ok));
            }
        }
    }
    if let Some(kind) = text("notification_type", 40) {
        out.insert("n".into(), json!(kind));
    }
    if let Some(agent) = text("agent_id", 80) {
        out.insert("a".into(), json!(agent));
    }
    // 提交任务的那一刻，前台窗口就是正在用的 AI 客户端或终端。
    if event == "UserPromptSubmit" {
        if let Some(hwnd) = hwnd {
            out.insert("w".into(), json!(hwnd));
        }
    }
    Some(Value::Object(out))
}

/// 把各家五花八门的工具名归成几类：agent / shell / edit / web / read / other。
fn tool_kind(tool: &str) -> &'static str {
    let name = tool.to_ascii_lowercase();
    // MCP 工具形如 mcp__server__tool，只看最后的工具名。
    let name = name.rsplit("__").next().unwrap_or(&name);
    let has = |keys: &[&str]| keys.iter().any(|k| name.contains(k));
    if has(&["todo", "plan"]) {
        "other"
    } else if name == "task" || has(&["agent"]) {
        "agent"
    } else if has(&["bash", "shell", "powershell", "exec_command", "terminal", "run_command", "execute_command"]) {
        "shell"
    } else if has(&["edit", "write", "patch", "replace", "create_file", "insert"]) {
        "edit"
    } else if has(&["web", "fetch", "browse", "url"]) {
        "web"
    } else if has(&["read", "grep", "glob", "view", "list", "search", "find", "ls"]) {
        "read"
    } else {
        "other"
    }
}

/// 命令里最值得猫关心的一类：commit > push > test > build > install。
fn command_class(command: &str) -> Option<&'static str> {
    const RANK: [&str; 5] = ["commit", "push", "test", "build", "install"];
    let lower = command.to_ascii_lowercase();
    let mut best: Option<&'static str> = None;
    for segment in lower.split(['\n', ';', '&', '|']) {
        if let Some(class) = segment_class(segment) {
            let rank = |c: &str| RANK.iter().position(|r| *r == c).unwrap_or(RANK.len());
            if best.is_none_or(|b| rank(class) < rank(b)) {
                best = Some(class);
            }
        }
    }
    best
}

fn segment_class(segment: &str) -> Option<&'static str> {
    let mut words = segment
        .split_whitespace()
        .map(|w| w.trim_matches(|c| c == '"' || c == '\'' || c == '(' || c == ')'))
        .filter(|w| !w.is_empty())
        // 跳过 VAR=1、sudo、npx、call、& 这类前缀。
        .skip_while(|w| w.contains('=') || matches!(*w, "sudo" | "npx" | "call" | "time" | "exec" | "pnpx" | "bunx"));
    let first = words.next()?;
    // 只认程序名本身：C:/x/git.exe -> git
    let program = first.rsplit(['/', '\\']).next().unwrap_or(first);
    let program = program.strip_suffix(".exe").or_else(|| program.strip_suffix(".cmd")).unwrap_or(program);
    let rest: Vec<&str> = words.collect();
    let sub = rest.iter().copied().find(|w| !w.starts_with('-'));
    let script_like = |s: &str, keys: &[&str]| keys.iter().any(|k| s.starts_with(k));
    const TESTS: [&str; 5] = ["test", "lint", "typecheck", "check", "e2e"];
    match program {
        "git" => {
            // git -C dir commit / git -c k=v push：跳过带参数的全局选项。
            let mut it = rest.iter().copied();
            while let Some(w) = it.next() {
                if w == "-c" || w == "-C" {
                    it.next();
                    continue;
                }
                if w.starts_with('-') {
                    continue;
                }
                return match w {
                    "commit" => Some("commit"),
                    "push" => Some("push"),
                    _ => None,
                };
            }
            None
        }
        "npm" | "pnpm" | "yarn" | "bun" => {
            let Some(sub) = sub else {
                return (program == "yarn").then_some("install");
            };
            let script = if matches!(sub, "run" | "run-script") {
                rest.iter().copied().filter(|w| !w.starts_with('-')).nth(1).unwrap_or("")
            } else {
                sub
            };
            if script_like(script, &TESTS) || script == "t" {
                Some("test")
            } else if script.starts_with("build") {
                Some("build")
            } else if matches!(sub, "i" | "install" | "add" | "ci") {
                Some("install")
            } else {
                None
            }
        }
        "cargo" => match sub? {
            "test" | "clippy" | "check" | "nextest" => Some("test"),
            "build" => Some("build"),
            "add" | "install" | "fetch" => Some("install"),
            _ => None,
        },
        "go" => match sub? {
            "test" | "vet" => Some("test"),
            "build" => Some("build"),
            "get" | "mod" => Some("install"),
            _ => None,
        },
        "python" | "python3" | "py" => {
            let module = rest.iter().position(|w| *w == "-m").and_then(|i| rest.get(i + 1)).copied()?;
            match module {
                "pytest" | "unittest" | "mypy" | "ruff" => Some("test"),
                "pip" => rest.contains(&"install").then_some("install"),
                _ => None,
            }
        }
        "pytest" | "jest" | "vitest" | "mocha" | "tsc" | "eslint" | "ruff" | "mypy" | "playwright" => Some("test"),
        "pip" | "pip3" | "uv" | "poetry" | "brew" | "conda" | "apt" | "apt-get" | "winget" | "choco" | "scoop" => {
            matches!(sub?, "install" | "add" | "sync").then_some("install")
        }
        "make" | "cmake" | "gradle" | "gradlew" | "mvn" | "dotnet" | "msbuild" | "vite" | "webpack" | "tauri" => {
            if rest.iter().any(|w| w.contains("test")) {
                Some("test")
            } else if program == "make" || rest.iter().any(|w| w.contains("build") || *w == "package") {
                Some("build")
            } else {
                None
            }
        }
        _ => None,
    }
}

/// 命令成败。Claude Code / WorkBuddy 把失败单独报成 PostToolUseFailure（被用户打断的不算失败）；
/// Codex 的 PostToolUse 结果是给模型看的文本，里面写着 "Process exited with code N"。
fn outcome(event: &str, input: &Value) -> Option<bool> {
    match event {
        "PostToolUseFailure" => (input["is_interrupt"].as_bool() != Some(true)).then_some(false),
        "PostToolUse" => {
            let response = input.get("tool_response").unwrap_or(&input["toolResponse"]);
            if response["interrupted"].as_bool() == Some(true) {
                return None;
            }
            for key in ["exit_code", "exitCode", "returncode", "return_code"] {
                if let Some(code) = response[key].as_i64() {
                    return Some(code == 0);
                }
            }
            // Claude Code / WorkBuddy 成功的命令：结构化结果、没被打断（失败另走 PostToolUseFailure）。
            if let Some(interrupted) = response["interrupted"].as_bool() {
                return (!interrupted).then_some(true);
            }
            // Codex：退出码只在输出正文之前的头部里找，免得把程序自己打印的字样当成退出码。
            let text = response.as_str()?;
            let head = text.find("Output:").map_or(text, |i| &text[..i]);
            exit_code_in(head).map(|code| code == 0)
        }
        _ => None,
    }
}

fn exit_code_in(text: &str) -> Option<i64> {
    let lower = text.to_ascii_lowercase();
    for marker in ["process exited with code", "exit code:", "exit code", "exited with code"] {
        if let Some(i) = lower.find(marker) {
            let tail = lower[i + marker.len()..].trim_start();
            let digits: String = tail.chars().take_while(|c| c.is_ascii_digit() || *c == '-').collect();
            if let Ok(code) = digits.parse() {
                return Some(code);
            }
        }
    }
    None
}

/// 客户端经由 PowerShell / cmd 转交 stdin 时，中文会被转成系统代码页（简体中文系统是 GBK）。
fn decode(raw: &[u8]) -> String {
    let raw = raw.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(raw);
    match std::str::from_utf8(raw) {
        Ok(s) => s.to_owned(),
        Err(_) => decode_ansi(raw).unwrap_or_else(|| String::from_utf8_lossy(raw).into_owned()),
    }
}

#[cfg(windows)]
fn decode_ansi(raw: &[u8]) -> Option<String> {
    use windows_sys::Win32::Globalization::{MultiByteToWideChar, CP_ACP};
    let len = i32::try_from(raw.len()).ok()?;
    if len == 0 {
        return Some(String::new());
    }
    // SAFETY: 两次调用都传入有效的输入切片；第二次的输出缓冲区长度取自第一次返回值。
    unsafe {
        let n = MultiByteToWideChar(CP_ACP, 0, raw.as_ptr(), len, std::ptr::null_mut(), 0);
        if n <= 0 {
            return None;
        }
        let mut wide = vec![0u16; n as usize];
        let n = MultiByteToWideChar(CP_ACP, 0, raw.as_ptr(), len, wide.as_mut_ptr(), n);
        if n <= 0 {
            return None;
        }
        wide.truncate(n as usize);
        Some(String::from_utf16_lossy(&wide))
    }
}

#[cfg(not(windows))]
fn decode_ansi(_: &[u8]) -> Option<String> {
    None
}

#[cfg(windows)]
fn foreground_window() -> Option<i64> {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    // SAFETY: 无参数的只读查询。
    let hwnd = unsafe { GetForegroundWindow() };
    (!hwnd.is_null()).then_some(hwnd as i64)
}

#[cfg(not(windows))]
fn foreground_window() -> Option<i64> {
    None
}

fn append(dir: &Path, event: &Value) -> io::Result<()> {
    let path = dir.join(EVENTS);
    if fs::metadata(&path).is_ok_and(|m| m.len() > ROTATE_BYTES) {
        let _ = fs::rename(&path, dir.join("events.old.jsonl"));
    }
    let mut line = serde_json::to_vec(event)?;
    line.push(b'\n');
    // 一次写完整的一行：多个钩子进程并发追加时不会交错。
    fs::OpenOptions::new().create(true).append(true).open(path)?.write_all(&line)
}

// ———————————————————— 读事件（桌宠主窗口轮询） ————————————————————

#[derive(Serialize)]
pub(crate) struct EventBatch {
    cursor: u64,
    events: Vec<Value>,
}

/// cursor 为空时只返回当前末尾：摸喵启动前积压的旧事件不再回放。
fn read_events(dir: &Path, cursor: Option<u64>) -> io::Result<EventBatch> {
    let path = dir.join(EVENTS);
    let mut file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Ok(EventBatch { cursor: 0, events: vec![] })
        }
        Err(e) => return Err(e),
    };
    let len = file.metadata()?.len();
    let Some(mut start) = cursor else {
        return Ok(EventBatch { cursor: len, events: vec![] });
    };
    // 文件被轮换过：从新文件开头读。
    if start > len {
        start = 0;
    }
    file.seek(SeekFrom::Start(start))?;
    let mut buf = Vec::new();
    file.take(READ_CHUNK).read_to_end(&mut buf)?;
    // 只消费完整的行，半行留到下次。
    let complete = buf.iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1);
    let events = buf[..complete]
        .split(|&b| b == b'\n')
        .filter_map(|line| serde_json::from_slice::<Value>(line).ok())
        .filter(Value::is_object)
        .collect();
    Ok(EventBatch { cursor: start + complete as u64, events })
}

#[tauri::command]
pub(crate) async fn read_agent_events(
    window: tauri::WebviewWindow,
    cursor: Option<u64>,
) -> Result<EventBatch, String> {
    if window.label() != crate::MAIN {
        return Err("仅桌宠主窗口能接收 AI 事件。".into());
    }
    read_events(&agent_dir(&user_home()?), cursor).map_err(|e| format!("读取 AI 事件失败：{e}"))
}

// ———————————————————— 启用 / 停用 ————————————————————

fn our_handler(handler: &Value, client: Client) -> bool {
    handler["type"] == "command" && handler["command"].as_str().is_some_and(|command| {
        command.trim_end().strip_suffix(&format!(" {HOOK_FLAG} {}", client.id())).is_some_and(|exe| {
            let exe = exe.trim_matches('\'').rsplit(['/', '\\']).next().unwrap_or("");
            exe.eq_ignore_ascii_case("MoMeow.exe") || exe.eq_ignore_ascii_case("MoMeow")
        })
    })
}

/// 删掉摸喵加的条目；清空后的事件数组和 hooks 对象一并删掉。返回是否删过东西。
fn strip(root: &mut Map<String, Value>, client: Client) -> Result<bool, String> {
    let Some(hooks) = root.get_mut("hooks") else {
        return Ok(false);
    };
    let Some(hooks) = hooks.as_object_mut() else {
        return Err("配置里的 hooks 不是对象，为避免误改，请手动检查。".into());
    };
    let mut changed = false;
    hooks.retain(|_, groups| {
        if let Some(groups) = groups.as_array_mut() {
            let mut removed = false;
            groups.retain_mut(|group| {
                let Some(handlers) = group.get_mut("hooks").and_then(Value::as_array_mut) else { return true };
                let before = handlers.len();
                handlers.retain(|h| !our_handler(h, client));
                removed |= handlers.len() != before;
                before == 0 || !handlers.is_empty()
            });
            changed |= removed;
            return !removed || !groups.is_empty();
        }
        true
    });
    if changed && hooks.is_empty() {
        root.remove("hooks");
    }
    Ok(changed)
}

fn add(root: &mut Map<String, Value>, client: Client, command: &str) -> Result<(), String> {
    strip(root, client)?;
    let hooks = root.entry("hooks").or_insert_with(|| json!({}));
    let hooks = hooks.as_object_mut().ok_or("配置里的 hooks 不是对象。")?;
    for event in client.events() {
        let groups = hooks.entry(*event).or_insert_with(|| json!([]));
        let groups = groups
            .as_array_mut()
            .ok_or_else(|| format!("配置里的 hooks.{event} 不是数组，为避免误改，请手动检查。"))?;
        let mut handler = json!({ "type": "command", "command": command, "timeout": 5 });
        // 每次调用工具都会触发的事件，在 Codex 里放到后台跑，绝不拖慢 AI（另两家没有这个字段）。
        if client == Client::Codex && event.ends_with("ToolUse") {
            handler["async"] = json!(true);
        }
        groups.push(json!({ "matcher": "", "hooks": [handler] }));
    }
    Ok(())
}

fn load(path: &Path) -> Result<Option<Map<String, Value>>, String> {
    let bytes = match fs::symlink_metadata(path) {
        Ok(m) if !m.is_file() => return Err(format!("{} 不是普通文件。", path.display())),
        Ok(m) if m.len() > MAX_CONFIG => return Err(format!("{} 过大。", path.display())),
        Ok(_) => fs::read(path).map_err(|e| format!("读取 {} 失败：{e}", path.display()))?,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("读取 {} 失败：{e}", path.display())),
    };
    let text = String::from_utf8(bytes).map_err(|_| format!("{} 不是 UTF-8 文本。", path.display()))?;
    let text = text.trim_start_matches('\u{feff}');
    if text.trim().is_empty() {
        return Ok(Some(Map::new()));
    }
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(map)) => Ok(Some(map)),
        Ok(_) => Err(format!("{} 的内容不是 JSON 对象，为避免误改，请手动检查。", path.display())),
        Err(e) => Err(format!("{} 不是有效的 JSON（{e}），为避免误改，请先修好它。", path.display())),
    }
}

/// 先写同目录临时文件再替换，读者只会看到完整的新旧版本。第一次修改前留一份备份。
fn save(path: &Path, root: &Map<String, Value>) -> Result<(), String> {
    let dir = path.parent().ok_or("配置路径无效。")?;
    fs::create_dir_all(dir).map_err(|e| format!("无法创建 {}：{e}", dir.display()))?;
    let backup = path.with_extension("json.momeow-backup");
    if path.exists() && !backup.exists() {
        fs::copy(path, &backup).map_err(|e| format!("备份 {} 失败：{e}", path.display()))?;
    }
    let mut text = serde_json::to_string_pretty(root).map_err(|e| e.to_string())?;
    text.push('\n');
    let tmp = dir.join(format!(".momeow-{}-{}.tmp", std::process::id(), now_ms()));
    let result = fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, path));
    if let Err(e) = result {
        let _ = fs::remove_file(&tmp);
        return Err(format!("写入 {} 失败：{e}", path.display()));
    }
    Ok(())
}

/// 钩子命令要能在 bash、PowerShell、cmd 里原样运行：Windows 用正斜杠且不加引号。
/// Codex 按命令内容的哈希记住用户的信任，所以命令必须跨版本保持不变（安装路径本身不随版本变）。
fn hook_command(exe: &Path, client: Client) -> Result<String, String> {
    #[cfg(windows)]
    {
        let mut path = exe.to_string_lossy().into_owned();
        if path.contains(' ') {
            path = short_path(exe).ok_or("摸喵的安装路径含空格，无法生成钩子命令。")?;
        }
        let path = path.trim_start_matches(r"\\?\").replace('\\', "/");
        if path.chars().any(|c| !(c.is_alphanumeric() || ":/._-~".contains(c))) {
            return Err("摸喵的安装路径含特殊字符，无法生成钩子命令。".into());
        }
        Ok(format!("{path} {HOOK_FLAG} {}", client.id()))
    }
    #[cfg(not(windows))]
    {
        let path = exe.to_string_lossy();
        if path.contains('\'') {
            return Err("摸喵的安装路径含单引号，无法生成钩子命令。".into());
        }
        Ok(format!("'{path}' {HOOK_FLAG} {}", client.id()))
    }
}

#[cfg(windows)]
fn short_path(path: &Path) -> Option<String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetShortPathNameW;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: 输入以 0 结尾；输出缓冲区长度取自第一次查询。
    unsafe {
        let n = GetShortPathNameW(wide.as_ptr(), std::ptr::null_mut(), 0);
        if n == 0 {
            return None;
        }
        let mut out = vec![0u16; n as usize];
        let n = GetShortPathNameW(wide.as_ptr(), out.as_mut_ptr(), n);
        if n == 0 || n as usize >= out.len() {
            return None;
        }
        out.truncate(n as usize);
        String::from_utf16(&out).ok()
    }
}

fn enable(home: &Path, client: Client, command: &str) -> Result<(), String> {
    if !client.config_dir(home).is_dir() {
        return Err("没有在这台电脑上找到这个 AI 客户端。".into());
    }
    let path = client.config_file(home);
    let mut root = load(&path)?.unwrap_or_default();
    let before = root.clone();
    add(&mut root, client, command)?;
    fs::create_dir_all(agent_dir(home)).map_err(|e| format!("无法创建摸喵事件目录：{e}"))?;
    // 内容没变就不写：Codex 的信任记录依赖文件内容，重复启用不应触发重新审核。
    if root != before {
        save(&path, &root)?;
    }
    let marker = agent_dir(home).join(format!("{}.disabled", client.id()));
    if marker.exists() {
        fs::remove_file(marker).map_err(|e| format!("恢复事件接收失败：{e}"))?;
    }
    Ok(())
}

fn disable(home: &Path, client: Client) -> Result<(), String> {
    let path = client.config_file(home);
    let Some(mut root) = load(&path)? else {
        return Ok(());
    };
    if !strip(&mut root, client)? {
        return Ok(());
    }
    // Codex 的 hooks.json 若只剩摸喵加过的内容，整个删掉，恢复成没有这个文件的样子。
    if client == Client::Codex && root.is_empty() {
        fs::remove_file(&path).map_err(|e| format!("删除 {} 失败：{e}", path.display()))?;
    } else {
        save(&path, &root)?;
    }
    let dir = agent_dir(home);
    fs::create_dir_all(&dir)
        .and_then(|_| fs::write(dir.join(format!("{}.disabled", client.id())), []))
        .map_err(|e| format!("钩子已移除，请重启客户端以停止旧会话的通知：{e}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ClientStatus {
    detected: bool,
    enabled: bool,
    config_path: PathBuf,
    /// 最近一次收到这个客户端事件的时间（毫秒）。Codex 要用户信任后才会有。
    last_event_at: Option<u64>,
}

fn last_events(dir: &Path) -> BTreeMap<String, u64> {
    let mut seen = BTreeMap::new();
    let Ok(mut file) = fs::File::open(dir.join(EVENTS)) else {
        return seen;
    };
    let len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut buf = Vec::new();
    if file.seek(SeekFrom::Start(len.saturating_sub(READ_CHUNK))).is_ok()
        && file.read_to_end(&mut buf).is_ok()
    {
        for line in buf.split(|&b| b == b'\n') {
            if let Ok(v) = serde_json::from_slice::<Value>(line) {
                if let (Some(c), Some(t)) = (v["c"].as_str(), v["t"].as_u64()) {
                    let slot = seen.entry(c.to_owned()).or_insert(0);
                    *slot = (*slot).max(t);
                }
            }
        }
    }
    seen
}

fn status(home: &Path) -> BTreeMap<&'static str, ClientStatus> {
    let last = last_events(&agent_dir(home));
    CLIENTS
        .into_iter()
        .map(|client| {
            let path = client.config_file(home);
            let enabled = load(&path)
                .ok()
                .flatten()
                .and_then(|root| root.get("hooks").cloned())
                .and_then(|hooks| {
                    hooks.as_object().map(|h| h.values().filter_map(Value::as_array).flatten()
                        .filter_map(|g| g["hooks"].as_array()).flatten().any(|h| our_handler(h, client)))
                })
                .unwrap_or(false);
            let item = ClientStatus {
                detected: client.config_dir(home).is_dir(),
                enabled,
                config_path: path,
                last_event_at: last.get(client.id()).copied(),
            };
            (client.id(), item)
        })
        .collect()
}

fn require_panel(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != crate::PANEL {
        return Err("请从摸喵菜单设置 AI 陪写代码。".into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn agent_hooks_status(
    window: tauri::WebviewWindow,
) -> Result<BTreeMap<&'static str, ClientStatus>, String> {
    require_panel(&window)?;
    Ok(status(&user_home()?))
}

#[tauri::command]
pub(crate) async fn agent_hooks_enable(
    window: tauri::WebviewWindow,
    client: Client,
) -> Result<BTreeMap<&'static str, ClientStatus>, String> {
    require_panel(&window)?;
    let home = user_home()?;
    let exe = env::current_exe().map_err(|e| format!("找不到摸喵程序路径：{e}"))?;
    enable(&home, client, &hook_command(&exe, client)?)?;
    Ok(status(&home))
}

#[tauri::command]
pub(crate) async fn agent_hooks_disable(
    window: tauri::WebviewWindow,
    client: Client,
) -> Result<BTreeMap<&'static str, ClientStatus>, String> {
    require_panel(&window)?;
    let home = user_home()?;
    disable(&home, client)?;
    Ok(status(&home))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SEQ: AtomicU64 = AtomicU64::new(0);

    struct Scratch(PathBuf);
    impl Scratch {
        fn new() -> Self {
            let n = SEQ.fetch_add(1, Ordering::Relaxed);
            let path = env::temp_dir().join(format!("momeow-agent-test-{}-{}-{n}", std::process::id(), now_ms()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    const CMD: &str = "C:/MoMeow/MoMeow.exe --momeow-hook claude";

    #[test]
    fn enable_preserves_user_settings_and_hooks_then_disable_restores_them() {
        let home = Scratch::new();
        let dir = home.0.join(".claude");
        fs::create_dir_all(&dir).unwrap();
        let original = json!({
            "model": "opus",
            "permissions": { "allow": ["Bash(ls)"] },
            "hooks": { "Stop": [{ "matcher": "", "hooks": [{ "type": "command", "command": "say done" }] }] }
        });
        fs::write(dir.join("settings.json"), serde_json::to_string(&original).unwrap()).unwrap();

        enable(&home.0, Client::Claude, CMD).unwrap();
        let after: Value = serde_json::from_slice(&fs::read(dir.join("settings.json")).unwrap()).unwrap();
        assert_eq!(after["model"], "opus");
        assert_eq!(after["hooks"]["Stop"].as_array().unwrap().len(), 2);
        assert_eq!(after["hooks"]["Stop"][0]["hooks"][0]["command"], "say done");
        assert!(after["hooks"]["Notification"][0]["hooks"][0]["command"].as_str().unwrap().contains(HOOK_FLAG));
        assert!(dir.join("settings.json.momeow-backup").exists());
        assert!(status(&home.0)["claude"].enabled);

        // 重复启用不重复追加。
        enable(&home.0, Client::Claude, CMD).unwrap();
        let again: Value = serde_json::from_slice(&fs::read(dir.join("settings.json")).unwrap()).unwrap();
        assert_eq!(again, after);

        disable(&home.0, Client::Claude).unwrap();
        let restored: Value = serde_json::from_slice(&fs::read(dir.join("settings.json")).unwrap()).unwrap();
        assert_eq!(restored, original);
        assert!(!status(&home.0)["claude"].enabled);
    }

    #[test]
    fn codex_hooks_file_is_created_and_removed() {
        let home = Scratch::new();
        fs::create_dir_all(home.0.join(".codex")).unwrap();
        let file = home.0.join(".codex").join("hooks.json");
        enable(&home.0, Client::Codex, "MoMeow --momeow-hook codex").unwrap();
        let v: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
        assert!(v["hooks"]["PermissionRequest"].is_array());
        assert!(v["hooks"].get("Notification").is_none());
        disable(&home.0, Client::Codex).unwrap();
        assert!(!file.exists());
        let marker = agent_dir(&home.0).join("codex.disabled");
        assert!(marker.exists());
        enable(&home.0, Client::Codex, "MoMeow --momeow-hook codex").unwrap();
        assert!(!marker.exists());
    }

    #[test]
    fn keeps_other_handlers_in_shared_groups() {
        let other = json!({"type":"command","command":"echo --momeow-hook claude"});
        let mut root = json!({"hooks":{"Stop":[{"hooks":[
            {"type":"command","command":CMD}, other.clone()
        ]}],"PreToolUse":[]}});
        assert!(strip(root.as_object_mut().unwrap(), Client::Claude).unwrap());
        assert_eq!(root["hooks"]["Stop"][0]["hooks"], json!([other]));
        assert_eq!(root["hooks"]["PreToolUse"], json!([]));
    }

    #[test]
    fn pairs_parallel_calls_and_ignores_interrupted_results() {
        let v = record(Client::Codex, &json!({
            "hook_event_name":"PostToolUse", "tool_name":"exec_command",
            "tool_use_id":"call_42", "tool_input":{"cmd":"npm test -- secret"},
            "tool_response":{"exit_code":1,"interrupted":true}
        }), None).unwrap();
        assert_eq!(v["id"], "call_42");
        assert_eq!(v["x"], "test");
        assert!(v.get("ok").is_none() && !v.to_string().contains("secret"));
    }

    #[test]
    fn refuses_missing_client_and_broken_config() {
        let home = Scratch::new();
        assert!(enable(&home.0, Client::Workbuddy, CMD).is_err());
        let dir = home.0.join(".workbuddy");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("settings.json"), "{ not json").unwrap();
        assert!(enable(&home.0, Client::Workbuddy, CMD).is_err());
        assert_eq!(fs::read_to_string(dir.join("settings.json")).unwrap(), "{ not json");
        fs::write(dir.join("settings.json"), r#"{"hooks": []}"#).unwrap();
        assert!(enable(&home.0, Client::Workbuddy, CMD).is_err());
    }

    #[test]
    fn record_keeps_only_safe_fields() {
        let input = json!({
            "hook_event_name": "UserPromptSubmit",
            "session_id": "abc-123",
            "prompt": "secret plan",
            "cwd": "F:\\WORK\\桌面宠物",
            "tool_name": "Bash",
        });
        let v = record(Client::Codex, &input, Some(42)).unwrap();
        assert_eq!(v["e"], "UserPromptSubmit");
        assert_eq!(v["c"], "codex");
        assert_eq!(v["s"], "abc-123");
        assert_eq!(v["w"], 42);
        let text = v.to_string();
        assert!(!text.contains("secret") && !text.contains("WORK"));
        assert!(record(Client::Codex, &json!({ "foo": 1 }), None).is_none());
    }

    #[test]
    fn classifies_tools_from_every_client() {
        for (tool, kind) in [
            ("Bash", "shell"),
            ("PowerShell", "shell"),
            ("exec_command", "shell"),
            ("Edit", "edit"),
            ("MultiEdit", "edit"),
            ("apply_patch", "edit"),
            ("Write", "edit"),
            ("TodoWrite", "other"),
            ("update_plan", "other"),
            ("WebSearch", "web"),
            ("WebFetch", "web"),
            ("Read", "read"),
            ("Grep", "read"),
            ("view_image", "read"),
            ("Task", "agent"),
            ("Agent", "agent"),
            ("spawn_agent", "agent"),
            ("mcp__fs__read_file", "read"),
        ] {
            assert_eq!(tool_kind(tool), kind, "{tool}");
        }
    }

    #[test]
    fn classifies_commands_without_keeping_them() {
        for (cmd, class) in [
            ("git commit -m \"fix: 修好了\"", Some("commit")),
            ("git -C F:/repo commit -am x", Some("commit")),
            ("git add . && git commit -m x && git push", Some("commit")),
            ("git push origin main", Some("push")),
            ("git status", None),
            ("npm test", Some("test")),
            ("npm run typecheck", Some("test")),
            ("pnpm run build:web", Some("build")),
            ("npm install && npm test", Some("test")),
            ("npm i -D vite", Some("install")),
            ("yarn", Some("install")),
            ("cargo test --lib agent_hooks", Some("test")),
            ("cargo build --release", Some("build")),
            ("python -m pytest -q", Some("test")),
            ("pip install requests", Some("install")),
            ("npx tsc --noEmit", Some("test")),
            ("CI=1 npx vitest run", Some("test")),
            ("C:/Program/git.exe commit -m x", Some("commit")),
            ("echo hello", None),
        ] {
            assert_eq!(command_class(cmd), class, "{cmd}");
        }
        let input = json!({
            "hook_event_name": "PostToolUse",
            "tool_name": "Bash",
            "tool_input": { "command": "git commit -m \"secret message\"" },
            "tool_response": "Chunk ID: 1\nWall time: 0.2 seconds\nProcess exited with code 0\nOutput:\n[main 1a2b3c] secret message",
        });
        let v = record(Client::Codex, &input, None).unwrap();
        assert_eq!((v["k"].as_str(), v["x"].as_str(), v["ok"].as_bool()), (Some("shell"), Some("commit"), Some(true)));
        assert!(!v.to_string().contains("secret"));
    }

    #[test]
    fn reads_outcomes_in_each_client_format() {
        let ev = |e: &str, extra: Value| {
            let mut v = json!({ "hook_event_name": e, "tool_name": "Bash", "tool_input": { "command": "npm test" } });
            v.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
            record(Client::Claude, &v, None).unwrap()["ok"].as_bool()
        };
        // Claude Code / WorkBuddy 实测格式
        assert_eq!(ev("PostToolUseFailure", json!({ "error": "Exit code 3", "is_interrupt": false })), Some(false));
        assert_eq!(ev("PostToolUseFailure", json!({ "error": "Interrupted", "is_interrupt": true })), None);
        assert_eq!(ev("PostToolUse", json!({ "tool_response": { "stdout": "exit code 1", "stderr": "", "interrupted": false } })), Some(true));
        // Codex 输出文本：只看头部，正文里打印的字样不算
        assert_eq!(ev("PostToolUse", json!({ "tool_response": "Wall time: 1 seconds\nProcess exited with code 2\nOutput:\nFAIL" })), Some(false));
        assert_eq!(ev("PostToolUse", json!({ "tool_response": "Process exited with code 0\nOutput:\nexit code 1" })), Some(true));
        assert_eq!(ev("PostToolUse", json!({ "tool_response": "Script completed\nOutput:\n" })), None);
        assert_eq!(ev("PreToolUse", json!({})), None);
    }

    #[test]
    fn decodes_non_utf8_input_without_breaking_json() {
        // 「桌」的 GBK 编码是 D7 C0。
        let mut raw = br#"{"hook_event_name":"Stop","cwd":"F:\\"#.to_vec();
        raw.extend_from_slice(&[0xD7, 0xC0]);
        raw.extend_from_slice(br#""}"#);
        let v: Value = serde_json::from_str(&decode(&raw)).unwrap();
        assert_eq!(v["hook_event_name"], "Stop");
    }

    #[test]
    fn reader_tails_complete_lines_and_survives_rotation() {
        let dir = Scratch::new();
        let first = read_events(&dir.0, None).unwrap();
        assert_eq!((first.cursor, first.events.len()), (0, 0));
        append(&dir.0, &json!({ "e": "UserPromptSubmit" })).unwrap();
        let start = read_events(&dir.0, None).unwrap();
        assert!(start.events.is_empty() && start.cursor > 0);
        append(&dir.0, &json!({ "e": "Stop" })).unwrap();
        fs::OpenOptions::new().append(true).open(dir.0.join(EVENTS)).unwrap().write_all(b"{\"e\":\"half").unwrap();
        let next = read_events(&dir.0, Some(start.cursor)).unwrap();
        assert_eq!(next.events.len(), 1);
        assert_eq!(next.events[0]["e"], "Stop");
        // 轮换后游标超出新文件长度，从头读。
        fs::write(dir.0.join(EVENTS), "{\"e\":\"Notification\"}\n").unwrap();
        let rotated = read_events(&dir.0, Some(next.cursor + 100)).unwrap();
        assert_eq!(rotated.events[0]["e"], "Notification");
    }
}
