use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    env, fs,
    io::{self, ErrorKind, Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

const SKILL: &str = include_str!("../../skills/momeow-pet/SKILL.md");
const MAX_BYTES: usize = 64 * 1024;
static TEMP_ID: AtomicU64 = AtomicU64::new(0);

fn user_home() -> Result<PathBuf, String> {
    let key = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    env::var_os(key)
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or_else(|| "找不到当前用户的主目录。".to_string())
}

fn inbox(home: &Path) -> PathBuf {
    home.join(".momeow").join("chat-pet")
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Client {
    Codex,
    Claude,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Installation {
    skill_path: PathBuf,
    profile_path: PathBuf,
}

impl Client {
    fn config_dir(self) -> Option<PathBuf> {
        let var = match self {
            Self::Codex => "CODEX_HOME",
            Self::Claude => "CLAUDE_CONFIG_DIR",
        };
        env::var_os(var).map(PathBuf::from)
    }
}

fn paths(home: &Path, client: Client, override_dir: Option<PathBuf>) -> Installation {
    let config = override_dir
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| match client {
            Client::Codex => home.join(".codex"),
            Client::Claude => home.join(".claude"),
        });
    Installation {
        skill_path: config.join("skills").join("momeow-pet").join("SKILL.md"),
        profile_path: inbox(home).join("pet.json"),
    }
}

/// Only inspect regular files, and cap the read even if a file grows after opening it.
fn read_file(path: &Path, limit: usize) -> io::Result<Option<Vec<u8>>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if !meta.is_file() => {
            return Err(io::Error::new(ErrorKind::InvalidInput, "需要普通文件"))
        }
        Ok(_) => {}
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(err),
    }
    let mut bytes = Vec::new();
    fs::File::open(path)?
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes)?;
    Ok(Some(bytes))
}

fn installed(path: &Path) -> bool {
    read_file(path, SKILL.len()).ok().flatten().as_deref() == Some(SKILL.as_bytes())
}

fn enable(paths: &Installation) -> Result<(), String> {
    let path = &paths.skill_path;
    fs::create_dir_all(paths.profile_path.parent().unwrap())
        .map_err(|e| format!("无法创建摸喵形象目录：{e}"))?;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| format!("无法创建聊天技能目录：{e}"))?;
    match fs::File::create_new(path) {
        Ok(mut file) => {
            if let Err(err) = file.write_all(SKILL.as_bytes()) {
                drop(file);
                let _ = fs::remove_file(path);
                return Err(format!("写入聊天技能失败：{err}"));
            }
            Ok(())
        }
        Err(err) if err.kind() == ErrorKind::AlreadyExists => {
            if installed(path) {
                Ok(())
            } else {
                Err(format!("同名技能已有其他内容，请检查 {}。", path.display()))
            }
        }
        Err(err) => Err(format!("无法安装聊天技能：{err}")),
    }
}

#[tauri::command]
pub(crate) async fn enable_chat_pet(
    window: tauri::WebviewWindow,
    client: Client,
) -> Result<Installation, String> {
    if window.label() != crate::PANEL {
        return Err("请从摸喵菜单启用聊天技能。".into());
    }
    let paths = paths(&user_home()?, client, client.config_dir());
    enable(&paths)?;
    Ok(paths)
}

#[tauri::command]
pub(crate) async fn chat_pet_clients(
    window: tauri::WebviewWindow,
) -> Result<BTreeMap<&'static str, Installation>, String> {
    if window.label() != crate::PANEL {
        return Err("请从摸喵菜单查看聊天技能。".into());
    }
    let home = user_home()?;
    let mut clients = BTreeMap::new();
    for (name, client) in [("codex", Client::Codex), ("claude", Client::Claude)] {
        let item = paths(&home, client, client.config_dir());
        if installed(&item.skill_path) {
            clients.insert(name, item);
        }
    }
    Ok(clients)
}

#[derive(Serialize)]
pub(crate) struct Submission {
    revision: String,
    source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<&'static str>,
}

fn submission(dir: &Path) -> io::Result<Option<Submission>> {
    let Some(bytes) = read_file(&dir.join("pet.json"), MAX_BYTES)? else {
        return Ok(None);
    };
    // FNV-1a is stable across app releases. A fresh requestId changes the bytes
    // even when someone explicitly asks to apply exactly the same appearance.
    let hash = bytes.iter().fold(0xcbf29ce484222325_u64, |hash, byte| {
        (hash ^ u64::from(*byte)).wrapping_mul(0x100000001b3)
    });
    let revision = format!("{hash:016x}");
    let (source, error) = if bytes.len() > MAX_BYTES {
        (String::new(), Some("形象文件超过 64 KiB。"))
    } else {
        match String::from_utf8(bytes) {
            Ok(text) => (text.trim_start_matches('\u{feff}').to_owned(), None),
            Err(_) => (String::new(), Some("请将形象文件保存为 UTF-8。")),
        }
    };
    Ok(Some(Submission {
        revision,
        source,
        error,
    }))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Status {
    Saved,
    Applied,
    Error,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Receipt {
    revision: String,
    status: Status,
    message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    request_id: Option<String>,
}

fn receipt(dir: &Path) -> io::Result<Option<Receipt>> {
    Ok(read_file(&dir.join("receipt.json"), MAX_BYTES)?
        .and_then(|bytes| serde_json::from_slice(&bytes).ok()))
}

fn pending(dir: &Path) -> io::Result<Option<Submission>> {
    let Some(input) = submission(dir)? else {
        return Ok(None);
    };
    if receipt(dir)?.is_some_and(|r| r.revision == input.revision && r.status != Status::Saved) {
        return Ok(None);
    }
    Ok(Some(input))
}

fn ack(dir: &Path, revision: &str, status: Status, message: &str) -> io::Result<bool> {
    let Some(input) = submission(dir)? else {
        return Ok(false);
    };
    if input.revision != revision {
        return Ok(false);
    }
    let message: String = message.chars().take(256).collect();
    if receipt(dir)?.is_some_and(|r| {
        r.revision == revision
            && (r.status != Status::Saved || (r.status == status && r.message == message))
    }) {
        return Ok(true);
    }
    let value: Option<serde_json::Value> = serde_json::from_str(&input.source).ok();
    let request_id = value
        .as_ref()
        .and_then(|v| v["requestId"].as_str())
        .filter(|id| !id.is_empty() && id.len() <= 128)
        .map(str::to_owned);
    let result = Receipt {
        revision: revision.into(),
        status,
        message,
        request_id,
    };
    // Readers (including the AI) always see a complete old or new receipt.
    let (mut file, tmp) = loop {
        let n = TEMP_ID.fetch_add(1, Ordering::Relaxed);
        let tmp = dir.join(format!(".receipt-{}-{n}.tmp", std::process::id()));
        match fs::File::create_new(&tmp) {
            Ok(file) => break (file, tmp),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    };
    let written = serde_json::to_writer(&mut file, &result).map_err(io::Error::from);
    drop(file);
    if let Err(err) = written.and_then(|_| fs::rename(&tmp, dir.join("receipt.json"))) {
        let _ = fs::remove_file(tmp);
        return Err(err);
    }
    Ok(true)
}

#[tauri::command]
pub(crate) async fn read_chat_pet(
    window: tauri::WebviewWindow,
) -> Result<Option<Submission>, String> {
    if window.label() != crate::MAIN {
        return Err("仅桌宠主窗口能接收聊天形象。".into());
    }
    pending(&inbox(&user_home()?)).map_err(|e| format!("读取聊天形象失败：{e}"))
}

#[tauri::command]
pub(crate) async fn ack_chat_pet(
    window: tauri::WebviewWindow,
    revision: String,
    status: Status,
    message: String,
) -> Result<bool, String> {
    if window.label() != crate::MAIN {
        return Err("仅桌宠主窗口能确认形象状态。".into());
    }
    ack(&inbox(&user_home()?), &revision, status, &message)
        .map_err(|e| format!("写入聊天形象回执失败：{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    struct Scratch(PathBuf);
    impl Scratch {
        fn new() -> Self {
            let nonce = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let seq = TEMP_ID.fetch_add(1, Ordering::Relaxed);
            let path = env::temp_dir().join(format!(
                "momeow-chat-test-{}-{nonce}-{seq}",
                std::process::id()
            ));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn installs_only_the_requested_skill_and_preserves_existing_content() {
        let scratch = Scratch::new();
        let home = &scratch.0;
        let codex = paths(home, Client::Codex, None);
        let claude = paths(home, Client::Claude, Some(home.join("claude-test")));
        assert_eq!(
            codex.skill_path,
            home.join(".codex/skills/momeow-pet/SKILL.md")
        );
        assert_eq!(
            paths(home, Client::Codex, Some(home.join("codex-test"))).skill_path,
            home.join("codex-test/skills/momeow-pet/SKILL.md")
        );
        assert_eq!(
            claude.skill_path,
            home.join("claude-test/skills/momeow-pet/SKILL.md")
        );
        assert_eq!(
            paths(home, Client::Claude, None).skill_path,
            home.join(".claude/skills/momeow-pet/SKILL.md")
        );
        enable(&codex).unwrap();
        enable(&codex).unwrap();
        assert!(installed(&codex.skill_path));
        assert_eq!(fs::read_to_string(&codex.skill_path).unwrap(), SKILL);
        assert!(!claude.skill_path.exists());
        assert!(!codex.profile_path.exists());
        fs::write(&codex.skill_path, "my edits").unwrap();
        assert!(enable(&codex).is_err());
        assert_eq!(fs::read_to_string(&codex.skill_path).unwrap(), "my edits");
    }

    #[test]
    fn handles_revisions_restarts_partial_writes_and_stale_acknowledgements() {
        let scratch = Scratch::new();
        let dir = &scratch.0;
        let profile = dir.join("pet.json");
        assert!(pending(dir).unwrap().is_none());
        fs::write(&profile, "{").unwrap();
        let partial = pending(dir).unwrap().unwrap();
        assert!(ack(dir, &partial.revision, Status::Error, "invalid").unwrap());
        assert!(pending(dir).unwrap().is_none());
        fs::write(
            &profile,
            "\u{feff}{\"requestId\":\"first\",\"name\":\"栗子\"}",
        )
        .unwrap();
        let first = pending(dir).unwrap().unwrap();
        assert!(first.source.starts_with('{'));
        assert!(ack(dir, &first.revision, Status::Saved, "waiting").unwrap());
        assert_eq!(pending(dir).unwrap().unwrap().revision, first.revision);
        assert!(ack(dir, &first.revision, Status::Applied, "ready").unwrap());
        assert!(pending(dir).unwrap().is_none());
        assert_eq!(
            receipt(dir).unwrap().unwrap().request_id.as_deref(),
            Some("first")
        );
        // A later editor turn may deliver the same cat under a fresh requestId.
        fs::write(&profile, r#"{"requestId":"second","name":"栗子"}"#).unwrap();
        assert!(!ack(dir, &first.revision, Status::Error, "stale").unwrap());
        let next = pending(dir).unwrap().unwrap();
        assert_ne!(first.revision, next.revision);
        assert!(ack(dir, &next.revision, Status::Applied, "ready").unwrap());
        assert!(ack(dir, &next.revision, Status::Saved, "late").unwrap());
        assert_eq!(receipt(dir).unwrap().unwrap().status, Status::Applied);
        assert!(pending(dir).unwrap().is_none());
    }

    #[test]
    fn returns_bounded_errors_for_large_or_malformed_input() {
        let scratch = Scratch::new();
        let profile = scratch.0.join("pet.json");
        fs::write(&profile, vec![b'x'; MAX_BYTES + 1]).unwrap();
        let too_large = pending(&scratch.0).unwrap().unwrap();
        assert!(too_large.error.is_some() && too_large.source.is_empty());
        fs::write(&profile, [0xff]).unwrap();
        let invalid = pending(&scratch.0).unwrap().unwrap();
        assert!(invalid.error.is_some() && invalid.source.is_empty());
    }
}
