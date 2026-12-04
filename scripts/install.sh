#!/bin/sh
# 摸喵 MoMeow 一键安装（macOS 11+，Apple Silicon / Intel 通用）
#
#   curl -fsSL https://raw.githubusercontent.com/manchunx7-bit/moyu-pals/main/scripts/install.sh | sh
#
# 做的事：查询 GitHub Releases 最新正式版 → 下载 Universal .dmg → 按 GitHub 提供的 SHA-256 校验
# → 拷贝到「应用程序」（没有写权限时装到 ~/Applications）→ 解除隔离属性 → 启动。
# 可选环境变量：MOMEOW_NO_LAUNCH=1 安装后不自动启动。

set -eu

REPO="manchunx7-bit/moyu-pals"

say() { printf '%s\n' "$*"; }
die() { printf '❌ %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "这个脚本只用于 macOS。Windows 请在 PowerShell 运行：irm https://raw.githubusercontent.com/$REPO/main/scripts/install.ps1 | iex"

work=$(mktemp -d "${TMPDIR:-/tmp}/momeow.XXXXXX")
mnt="$work/mnt"
cleanup() {
  if [ -d "$mnt" ]; then hdiutil detach "$mnt" -quiet >/dev/null 2>&1 || true; fi
  rm -rf "$work"
}
trap cleanup EXIT INT TERM

say "🐾 正在查询摸喵最新版本…"
# 用系统自带的 JavaScript for Automation 解析 JSON，不依赖 jq / python。
cat > "$work/pick.js" <<'JS'
ObjC.import('Foundation');
function run(argv) {
  var text = $.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null).js;
  var rel = JSON.parse(text);
  if (argv[1] === 'manifest') return 'v' + rel.version;
  var dmgs = (rel.assets || []).filter(function (a) { return /\.dmg$/i.test(a.name); });
  var pick = dmgs.filter(function (a) { return /universal/i.test(a.name); })[0] || dmgs[0];
  if (!pick) return '';
  var digest = String(pick.digest || '').replace(/^sha256:/, '');
  return [rel.tag_name, pick.name, pick.browser_download_url, digest].join('\t');
}
JS

info=""
if curl -fsSL -H "Accept: application/vnd.github+json" -H "User-Agent: MoMeow-Installer" \
     "https://api.github.com/repos/$REPO/releases/latest" -o "$work/release.json" 2>/dev/null; then
  info=$(osascript -l JavaScript "$work/pick.js" "$work/release.json" release)
fi

if [ -n "$info" ]; then
  tag=$(printf '%s' "$info" | cut -f1)
  name=$(printf '%s' "$info" | cut -f2)
  url=$(printf '%s' "$info" | cut -f3)
  sha=$(printf '%s' "$info" | cut -f4)
else
  # API 被限流时改读自动更新用的发布清单（不走 API，没有频率限制）。
  say "GitHub API 暂时不可用，改用发布清单…"
  curl -fsSL "https://github.com/$REPO/releases/latest/download/latest.json" -o "$work/latest.json" \
    || die "无法访问 GitHub，请检查网络后重试。"
  tag=$(osascript -l JavaScript "$work/pick.js" "$work/latest.json" manifest)
  name="MoMeow_${tag#v}_universal.dmg"
  url="https://github.com/$REPO/releases/download/$tag/$name"
  sha=""
  curl -fsIL "$url" >/dev/null 2>&1 \
    || die "最新版本 $tag 里没有 macOS 安装包，请到 https://github.com/$REPO/releases 查看。"
fi

say "⬇️  下载 $name …"
curl -fL --progress-bar "$url" -o "$work/$name" || die "下载失败，请稍后重试。"

if [ -n "$sha" ]; then
  actual=$(shasum -a 256 "$work/$name" | cut -d' ' -f1)
  [ "$actual" = "$sha" ] || die "SHA-256 校验失败（期望 $sha，实际 $actual），已放弃安装。"
  say "🔒 SHA-256 校验通过"
else
  say "⚠️  GitHub 没有返回这个文件的校验值，跳过 SHA-256 校验。"
fi

mkdir -p "$mnt"
hdiutil attach "$work/$name" -nobrowse -readonly -noautoopen -mountpoint "$mnt" -quiet \
  || die "无法打开 $name。"
src=$(find "$mnt" -maxdepth 1 -name '*.app' -print | head -n 1)
[ -n "$src" ] || die "安装包里没有找到 .app。"
app_name=$(basename "$src")

dest_dir="/Applications"
if [ ! -w "$dest_dir" ]; then
  dest_dir="$HOME/Applications"
  mkdir -p "$dest_dir"
fi
dest="$dest_dir/$app_name"

osascript -e "quit app \"${app_name%.app}\"" >/dev/null 2>&1 || true
pkill -x "${app_name%.app}" >/dev/null 2>&1 || true

say "📦 正在安装到 $dest_dir …"
rm -rf "$dest"
ditto "$src" "$dest"
xattr -cr "$dest" 2>/dev/null || true

say "✅ 摸喵 $tag 安装完成！"
if [ "${MOMEOW_NO_LAUNCH:-0}" != "1" ]; then
  open "$dest"
  say "   猫已经出现在程序坞旁了。右键点猫打开菜单，按 Control+Option+L 试试激光笔。"
fi
say "   打字陪伴和全局快捷键需要在「系统设置 → 隐私与安全性 → 辅助功能」里允许 MoMeow（可选）。"
