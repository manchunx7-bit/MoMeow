# 发版与自动更新

## 原理

```
npm run release -- patch    同步版本号 → 提交 → 打 tag v0.1.1
git push && git push origin v0.1.1
        ↓
GitHub Actions (.github/workflows/release.yml)
  Windows（NSIS 安装包 + Scoop 便携包）→ macOS（Universal .app.tar.gz / .dmg）→ 私钥签名(.sig) → 合并生成 latest.json → 上传到 Release 草稿
        ↓
你在 Releases 页面点「Publish release」
        ↓
用户端：启动 30 秒后检查一次，之后每 6 小时检查一次
  https://github.com/<仓库>/releases/latest/download/latest.json
  有新版本 → 托盘提示出现「有新版本 vX」+ 桌宠头顶出现「立即更新」+ 菜单面板顶部出现更新条
  点「更新」→ 下载 → 验签 → 静默安装 → 自动重启
```

- 版本号只认 `package.json`。`tauri.conf.json` 直接引用它，`Cargo.toml` 由发版脚本同步。
- 更新说明取自 `CHANGELOG.md` 里对应的 `## vX.Y.Z` 一节，发版前必须先写好。
  构建时它会被写进 `latest.json`，**事后在 GitHub 上改 Release 正文不会影响用户看到的更新说明**。
- 更新检查地址由 CI 按当前仓库自动生成，本地配置默认使用官方发布地址。
- 只有**已发布**（非草稿、非预发布）的 Release 才会被 `releases/latest` 指向，所以草稿阶段可以先自己下载安装包试一试。

## 一次性准备

1. 签名密钥已生成在 `%USERPROFILE%\.tauri\`：
   - `moyu-pals.key`：私钥（**绝不能公开**）
   - `moyu-pals.key.password`：私钥密码
   - `moyu-pals.key.pub`：公钥（已写入 `tauri.conf.json`）
2. **把这三个文件备份到安全的地方**（密码管理器、加密网盘）。私钥丢了，已安装的用户就再也收不到更新，只能手动重装。
3. 在 GitHub 仓库 Settings → Secrets and variables → Actions → New repository secret 里添加：
   - `TAURI_SIGNING_PRIVATE_KEY`：`moyu-pals.key` 的完整内容
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：`moyu-pals.key.password` 的内容

## 每次发版

1. 在 `CHANGELOG.md` 顶部加一节 `## vX.Y.Z`，第一行写最想让用户看到的那句话，然后提交。
2. `npm run release -- patch`（或 `minor` / `major` / `1.2.3`；加 `--push` 会顺便推送）。
3. 在 Actions 的 Release 页面查看构建。需重跑某个已存在的版本时，选择 **Run workflow**，从 `main` 启动并填写原标签（例如 `v0.1.0`）。构建使用该标签的源码。
4. 两端构建成功后核验 Windows x64 安装包、macOS Universal `.dmg` 和 `.app.tar.gz`、更新签名、更新清单 `latest.json` 和 Scoop 便携包，再将 Release 草稿发布。缺少清单时保持草稿，否则旧版检查地址会返回 404。发布后复查公开的 `releases/latest/download/latest.json`。
5. 如果只想在不发版的前提下从当前分支构建测试版 macOS `.dmg`，可在 Actions 页面手动触发 **Build macOS**（`.github/workflows/build-macos.yml`），选择 `universal` / `aarch64` / `x86_64` 后从 Artifacts 下载。

## 本地验证签名打包（可选）

Windows：

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/moyu-pals.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat ~/.tauri/moyu-pals.key.password)"
npm run tauri build
```

macOS（需在 Mac 上执行并提前安装双架构 target：`rustup target add aarch64-apple-darwin x86_64-apple-darwin`）：

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/moyu-pals.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat ~/.tauri/moyu-pals.key.password)"
npx tauri build --target universal-apple-darwin
```

日常开发用 `启动摸喵.bat` 或 `npm run tauri:dev`，都不需要密钥。开发构建不会自动检查更新，但点页脚的版本号仍然可以手动检查。

## 不要改的东西

- `tauri.conf.json` 里的 `identifier`（`com.deskpals.pet`）：改了会被当成另一个应用，旧版本无法升级上来。
- `plugins.updater.pubkey`：必须和 CI 用来签名的私钥配对。
