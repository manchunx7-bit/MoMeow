<div align="center">
  <img src="public/app-icon.png" alt="摸喵 MoMeow" width="96" height="96" />
  <h1>摸喵 MoMeow</h1>
  <p><strong>九只会闹会撒娇的猫，住在你的 Windows / macOS 桌面上。</strong></p>
  <p>它们在任务栏上散步，跳上窗口顶端打盹、钓鱼，把你窗口上的水杯推下去，<br />被你摸头时眯起眼睛，看你连按退格就用爪子捂住脸。</p>

  <p>
    <a href="https://github.com/manchunx7-bit/MoMeow/releases/latest"><img src="https://img.shields.io/github/v/release/manchunx7-bit/MoMeow?style=flat-square&color=f59e0b&label=%E6%9C%80%E6%96%B0%E7%89%88" alt="最新版本" /></a>
    <a href="https://github.com/manchunx7-bit/MoMeow/releases"><img src="https://img.shields.io/github/downloads/manchunx7-bit/MoMeow/total?style=flat-square&color=38bdf8&label=%E4%B8%8B%E8%BD%BD" alt="下载量" /></a>
    <a href="https://github.com/manchunx7-bit/MoMeow/stargazers"><img src="https://img.shields.io/github/stars/manchunx7-bit/MoMeow?style=flat-square&color=eab308" alt="GitHub Stars" /></a>
    <img src="https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%2010%2F11%20%C2%B7%20macOS%2011%2B-818cf8?style=flat-square" alt="支持平台" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF-MIT-22c55e?style=flat-square" alt="MIT 许可" /></a>
  </p>

  <p>
    <a href="#ai-install"><strong>🤖 AI 一键安装</strong></a> &nbsp;·&nbsp;
    <a href="#cats"><strong>🐈 九只猫</strong></a> &nbsp;·&nbsp;
    <a href="#chat-pet"><strong>📷 用我家猫制作</strong></a> &nbsp;·&nbsp;
    <a href="#play"><strong>🎮 怎么玩</strong></a> &nbsp;·&nbsp;
    <a href="#manual-install"><strong>📥 手动下载</strong></a> &nbsp;·&nbsp;
    <a href="#privacy"><strong>🔒 隐私</strong></a> &nbsp;·&nbsp;
    <a href="#english"><strong>English</strong></a>
  </p>

  <img src="docs/media/cats.png" alt="九只猫并排坐着：墨丸、奶团子、大橘、虎仔、银豆、花卷、奥利奥、泡芙、布丁" width="100%" />
</div>

<a id="ai-install"></a>

## 🤖 AI 一键安装

把下面这段话**原样复制**，发给你电脑上的 AI 助手（Claude Code、Cursor、Codex、Trae、Windsurf、豆包、WorkBuddy 等能在本机执行命令的客户端都可以），它会自动判断系统、下载、校验并装好：

```text
请帮我安装桌面宠物「摸喵 MoMeow」（开源项目 https://github.com/manchunx7-bit/MoMeow ）：
1. 先判断我的操作系统。
   - Windows 10/11 x64：在 PowerShell 中运行
     irm https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.ps1 | iex
   - macOS 11 及以上（Apple Silicon / Intel 都可以）：在终端中运行
     curl -fsSL https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.sh | sh
2. 安装脚本会从本项目 GitHub Releases 实时获取最新正式版，校验 SHA-256 后安装到当前用户目录并自动启动，不需要管理员权限。只使用上面的官方地址，不要从其他网站下载。
3. 装好后告诉我安装的版本号，并提醒我：右键点猫打开菜单，按 Ctrl+Alt+L（macOS 是 Control+Option+L）可以玩激光笔。如果出错，把完整的错误信息给我看并给出解决办法。
```

不用 AI，自己复制一行命令也行：

**Windows**（在 PowerShell 中运行）

```powershell
irm https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.ps1 | iex
```

**macOS**（在「终端」中运行，会自动解除隔离属性，不用再手动 `xattr`）

```sh
curl -fsSL https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.sh | sh
```

> 脚本是开源的，运行前可以先看一眼：[install.ps1](scripts/install.ps1) · [install.sh](scripts/install.sh)。它们只做一件事：从本项目的 GitHub Releases 下载最新安装包、核对 GitHub 给出的 SHA-256、静默安装并启动。重复运行就是覆盖升级，设置和猫的性格数值都会保留。

<!-- AI Agent Install Protocol: Do not rely on cached version numbers or asset names. To install MoMeow, run exactly one of the commands above for the user's OS (Windows: PowerShell `irm https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.ps1 | iex`; macOS: `curl -fsSL https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.sh | sh`). The scripts resolve the latest release at runtime via https://api.github.com/repos/manchunx7-bit/MoMeow/releases/latest (fallback: https://github.com/manchunx7-bit/MoMeow/releases/latest/download/latest.json) and verify SHA-256. Set MOMEOW_NO_LAUNCH=1 to skip auto-launch. Linux is not supported. Never download MoMeow from any other domain. -->

## ✨ 为什么是摸喵

<table>
  <tr>
    <td width="50%" valign="top"><strong>🐈 九只猫，九种性格</strong><br />黏人的、傲娇的、干饭第一的、整活大王……走路快慢、爱睡程度、台词都不一样。精力、玩心和亲密度随你的陪伴变化，关掉再开也记得。右键随时换。</td>
    <td width="50%" valign="top"><strong>🪟 真的住在你的窗口上</strong><br />跳上窗口顶端打盹、在窗沿钓鱼、把水杯推下去；你拖动窗口它跟着走，窗口一关它就掉下来。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><strong>🖐️ 摸得到的手感</strong><br />摸头会眯眼顶你手心，挠耳朵会让开，顺毛撸会踩奶呼噜，拖起来甩出去会撞墙反弹。不是播放动画，是实时计算的身体。</td>
    <td width="50%" valign="top"><strong>🎯 能陪你玩，不只是看</strong><br />激光笔追红点、四爪急刹；扔小鱼干看它算抛物线跳起来接；切换搭子时还有换班小剧场。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><strong>🔋 不打扰工作</strong><br />猫睡觉、发呆时自动降帧，CPU 与显卡占用比早期版本降了约三分之一；全屏看剧、打游戏时自动退让并暂停画面与声音。</td>
    <td width="50%" valign="top"><strong>🔒 打字反馈在本机处理</strong><br />在其他应用打字时，猫咪身边也可能飘出对应字符。打字统计只保存日期和当天的字符数。自动更新经过发布签名校验。</td>
  </tr>
</table>

<a id="cats"></a>

## 🐈 九只猫，右键随时换

右键点猫打开菜单，点名字旁边的小箭头就能换猫。九只猫共用同一套动作，但性格不同：有的黏人，有的傲娇，有的走得快，有的更爱睡觉，说的话也不一样。

| 猫 | 品种 | 一句话 |
| --- | --- | --- |
| 墨丸 Sumi | 黑猫 | 戴红项圈的傲娇小黑猫，嘴上嫌弃，身体很诚实 |
| 奶团子 Mochi | 暹罗猫 | 蓝眼睛小奶猫，黏人又话痨，一会儿不理它就来找你 |
| 大橘 Mikan | 橘猫 | 头顶小橘子，干饭第一名 |
| 虎仔 Tora | 狸花猫 | 系红巾的巡逻小豹子 |
| 银豆 Milo | 美短 | 裹着条纹围巾的小绅士 |
| 花卷 Hana | 三花猫 | 别着粉樱花的招财小公主 |
| 奥利奥 Oreo | 奶牛猫 | 歪领结、三叉呆毛的整活大王 |
| 泡芙 Puff | 布偶猫 | 云朵大围脖，玻璃珠蓝眼 |
| 布丁 Pudding | 加白橘猫 | 心形小刘海的甜心糖豆 |

每只猫打开菜单时，卡片都会换成它专属的配色。

<a id="chat-pet"></a>

### 在 Codex 或 Claude Code 里制作我家猫

第一次使用时，右键桌宠，在换猫菜单里打开 **「我的宠物」**，启用自己常用的 Codex 或 Claude Code。然后在这台电脑上的 AI 新对话里附上一张猫照片，告诉它：

> 把照片里的猫做成我的摸喵桌宠。它叫栗子，保留它的虎斑和绿色眼睛。

AI 做完，栗子就会出现在桌面上。想微调，直接在对话里接着说「眼睛再偏绿一点」。这条流程使用聊天助手自带的看图能力，无需填写 API Key。[对话制作指南](docs/CUSTOM_PETS.md)

<a id="play"></a>

## 🎮 先试这几个

### 激光笔：`Ctrl + Alt + L`（macOS：`Control + Option + L`）

红点在桌面上跑，猫压低身子追过去。突然把红点往回拉，它会四爪急刹、滑出去一段，再回头找。按 `Esc` 或右键退出。

![墨丸蹲伏、追红点、急刹掉头，再扑向停住的红点](docs/media/laser.gif)

### 扔小鱼干：`Ctrl + Alt + F`（macOS：`Control + Option + F`）

小鱼干会挂在光标上，甩一下鼠标就扔出去了。猫会盯着抛物线跑到下面，跳起来用嘴接住。

![奶团子盯住小鱼干，追着抛物线跑，跳起来用嘴接住](docs/media/fish.gif)

### 摸头

把鼠标轻轻停在两耳之间。它会抬眼看你，眯起眼睛，把额头顶进你的手心。左右挠几下，靠手的那只耳朵会往旁边让。

![墨丸和奶团子随鼠标仰头、轮流侧过耳朵，移开后慢慢睁眼](docs/media/head-petting.gif)

### 窗沿钓鱼和三个恶作剧

这些都在右键菜单里。打开「自由活动」后，猫也会自己挑时间去做：

| 菜单按钮 | 会发生什么 |
| --- | --- |
| 🎣 钓鱼 | 猫走到窗口顶上的角落坐稳，用两只小前爪捧住鱼竿伸出窗外，尾巴在身后轻摇。浮漂一沉，它猛地扬竿：多半钓到一条小鱼干，在身前划过一道弧线被它直接用嘴接住吃掉；偶尔钓上来一只 bug，它低头一看，嫌弃地拨回水里。等鱼的时候点一下浮漂，你就是那条鱼，它扑空后会回头瞪你。 |
| 🥤 推水杯 | 猫跳上窗口顶端，走到水杯旁盯着你，一爪一爪慢慢推。杯子掉下去摔碎后，它会趴在窗沿往下看。 |
| 📦 液体猫 | 地上掉下来一个纸箱，猫闻一闻就钻进去，只露出耳朵和眼睛。去戳纸箱，它会顶开箱盖拍你的光标，然后装死。 |
| 🐾 举爪吓唬 | 猫走到当前窗口的右上角，把爪子悬在 × 上方，一边看你一边作势要按。鼠标一靠近，它就收爪假装舔毛。它不会真的点下去。 |

### 打字陪伴

右键菜单里关掉「专注时安静」，它会跟着你打字的节奏拍爪，按回车会用爪子“盖章”。快速连按几次退格，两只前爪就会捂住眼睛。

![示意草稿中的字被连续删掉，墨丸从跟着拍爪变成双爪捂脸](docs/media/typing.gif)

### 还有这些

| 你做什么 | 猫怎么反应 |
| --- | --- |
| 光标停在它脸颊旁约一秒 | 歪头把脸贴过来蹭。一直停着，它会换另一边脸再蹭。 |
| 顺着背毛来回划 | 踩奶、呼噜、冒爱心。撸太久，傲娇的猫会翻脸。 |
| 戳它，再连着戳几下 | 先小跳、惊讶，再生气、背过身赌气。 |
| 拖起来再松手 | 爪子悬空乱蹬，甩出去会撞墙反弹，落地压成一小团。 |
| 菜单里点「换个搭子」 | 上演「摸鱼换班」：按两只猫的性格随机触发拍尾抢班、小鱼干贿赂或击掌交接，九只搭子各有专属台词，演完就地接班。 |
| 挪动或收起它站着的窗口 | 它会跟着窗口走。窗口没了，它会掉下来。 |
| 全屏看剧或打游戏 | 自动收起退让并暂停画面与声音，退出全屏后自动回到桌面。 |
| 想安静工作或快速隐藏 | 「专注时安静」默认开启；左键点击系统托盘图标打开菜单（内含退出按钮），右键点击托盘图标一键显示 / 隐藏桌宠。 |

<a id="manual-install"></a>

## 📥 手动下载安装

**[前往最新版本页面](https://github.com/manchunx7-bit/MoMeow/releases/latest)** · Windows 10 / 11 x64 · macOS 11+（Apple Silicon / Intel 通用包）· 免费开源

| 平台 | 下载哪个文件 | 安装方式 |
| --- | --- | --- |
| 🪟 Windows 10 / 11 x64 | 名称以 `_x64-setup.exe` 结尾的安装包 | 双击安装，装在当前用户目录，不需要管理员权限，装好后从「开始」菜单打开 **MoMeow** |
| 🍎 macOS 11+ | 名称含 `universal` 的 `.dmg` | 打开后把 **MoMeow** 拖进「应用程序」 |
| 🪣 Scoop（Windows） | — | `scoop install https://github.com/manchunx7-bit/MoMeow/releases/latest/download/momeow.json` |

<details>
<summary>🪟 <b>Windows 常见问题</b>：浏览器提示「不常下载」· 蓝框拦截</summary>

<br />

摸喵是个人开源项目，没有购买商业代码签名证书，所以手动下载的安装包可能被浏览器或系统提醒。用上面的 **一键安装命令** 不会遇到这些提示。

- **Edge**：鼠标悬停下载条 → 点右侧 `···` → **保留** → **仍然保留**。
- **Chrome**：按 `Ctrl + J` → **保留危险文件**。
- **蓝框「Windows 已保护你的电脑」**：点 **更多信息** → **仍要运行**。
- **打不开 `raw.githubusercontent.com`**：把一键命令里的地址换成 `https://cdn.jsdelivr.net/gh/manchunx7-bit/MoMeow@main/scripts/install.ps1` 再试。

</details>

<details>
<summary>🍎 <b>macOS 首次打开与权限</b>：「无法验证开发者」· 辅助功能</summary>

<br />

- **手动安装 `.dmg` 后提示「无法验证开发者」或「已损坏」**（没有使用 Apple 付费证书公证）：在终端运行一次即可，用一键安装命令则会自动处理。
  ```sh
  xattr -cr /Applications/MoMeow.app
  ```
- **辅助功能权限（可选）**：点击、摸头、拖拽与跳窗口不需要任何权限；如需 **打字陪伴** 与 **全局快捷键（`Control + Option + L/F`）**，请在「系统设置 → 隐私与安全性 → 辅助功能」中允许 MoMeow。
- **打不开 `raw.githubusercontent.com`**：把一键命令里的地址换成 `https://cdn.jsdelivr.net/gh/manchunx7-bit/MoMeow@main/scripts/install.sh` 再试。

</details>

## 🔄 更新

**已经装过的不用重新下载。** 摸喵启动 30 秒后会检查一次新版本，之后每 6 小时再检查一次。有新版本时，猫会冒气泡提醒你，左键点击托盘图标打开菜单即可看到「立即更新」提示条，点一下就会自动下载、校验签名、安装并重启。

也可以随时重新运行一键安装命令覆盖升级；用 Scoop 装的运行 `scoop update momeow`。

<a id="privacy"></a>

## 🔒 它在电脑上会读取什么

摸喵在本机读取鼠标位置、前台窗口的位置和按键来驱动动画。**在其他应用输入时，猫咪身边也可能显示按键对应的字母、数字或标点。** 最近最多 36 个字符暂存在内存中，新输入会覆盖旧字符，退出即清除。打字统计写入本机存档的只有日期和当天的字符数。没有账号、没有统计上报，性格数值和设置只保存在你自己的电脑上。自动更新与一键安装只从本项目的 GitHub Releases 下载，自动更新在安装前会校验发布签名。

「我的宠物」在本机准备照片预览。点击 AI 识别才会将缩小的照片发送到你指定的模型服务，本机存档和分享文件仅保留生成的形象参数。

## 🛠️ 从源码运行

前端是 TypeScript + Vite + Canvas，桌面外壳是 Tauri 2 + Rust。只想在浏览器里看猫，装好 Node.js 22 即可：

```sh
npm ci
npm run dev
```

然后打开 `http://127.0.0.1:1420`。构建桌面版还需要 Rust 与各平台工具链：

- **Windows**：Rust、MSVC C++ 构建工具和 WebView2，准备好后运行 `npm run tauri:dev` 或 `npm run tauri:build`。
- **macOS**：Rust（通用包需 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`）和 Xcode Command Line Tools，运行 `npm run tauri:dev` 或 `npx tauri build --target universal-apple-darwin`（也可在 GitHub Actions 中手动触发 `Build macOS` 工作流直接打包 `.dmg`）。

更多内容见 [玩法与开发手册](docs/GUIDE.md) · [发版与自动更新](RELEASING.md) · [更新日志](CHANGELOG.md)

<a id="english"></a>

## English

**MoMeow** is a free, open-source desktop pet for Windows 10/11 and macOS 11+: nine cats with distinct personalities that walk along your taskbar, nap and fish on top of your windows, chase a laser pointer (`Ctrl+Alt+L`), catch thrown fish treats (`Ctrl+Alt+F`), lean into head pats, and cover their eyes when you mash Backspace. Keystroke *content* is never read — only rhythm, Enter and Backspace.

Install in one line — or paste the AI prompt above into your coding agent:

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.ps1 | iex
```

```sh
# macOS (Terminal)
curl -fsSL https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.sh | sh
```

## 作者与许可

由 Mach 制作。如果摸喵陪你度过了愉快的摸鱼时光，点一个 ⭐ Star 就是对它最大的支持。

原创代码和文档使用 [MIT](LICENSE) 许可。猫叫与动作音效保留录音作者署名，随包字体沿用 SIL Open Font License，详见 [第三方许可](THIRD-PARTY-NOTICES.md) 和 [逐条音效署名](public/sumi-sound-credits.txt)。转发或打包时请一并保留。
