# 摸鱼搭子 MoyuPals

一群住在 Windows / macOS 桌面上的猫。你上班，它们在任务栏（或 macOS 程序坞旁）散步、跳上窗口顶端打盹，偶尔把你窗口上的水杯推下去，再一脸无辜地看着你。

![九只猫并排坐着：墨丸、奶团子、大橘、虎仔、银豆、花卷、奥利奥、泡芙、布丁](docs/media/cats.png)

**[下载最新版](https://github.com/manchunx7-bit/moyu-pals/releases/latest)** · Windows 10 / 11 x64 & macOS 11+ (Apple Silicon / Intel Universal) · 免费开源

## 安装

### Windows

1. 打开[最新版本页面](https://github.com/manchunx7-bit/moyu-pals/releases/latest)，下载名称以 `_x64-setup.exe` 结尾的安装包。
2. 双击安装。不需要管理员权限，装在当前用户目录下。
3. 从「开始」菜单打开 **MoyuPals**，猫会出现在任务栏上方。

<details>
<summary>用 Scoop 安装</summary>

```powershell
scoop install https://github.com/manchunx7-bit/moyu-pals/releases/latest/download/moyupals.json
```

Scoop 会按发布清单核对便携包的 SHA-256，并把 MoyuPals 加进开始菜单。

</details>

### macOS

1. 打开[最新版本页面](https://github.com/manchunx7-bit/moyu-pals/releases/latest)，下载通用版（Universal）`.dmg` 安装包（同时支持 Apple Silicon 与 Intel Mac，需 macOS 11 及以上）。
2. 打开 `.dmg`，将 **MoyuPals** 拖入「应用程序（Applications）」。
3. 若首次启动提示「无法验证开发者」或「已损坏」（因未使用 Apple Developer 付费证书公证），在终端运行一次解除隔离属性后即可正常打开：
   ```sh
   xattr -cr /Applications/MoyuPals.app
   ```
4. **辅助功能权限（可选）**：点击、摸头、拖拽与跳窗口无需任何权限即可直接使用；如需**打字陪伴**与**全局快捷键（`Control + Option + L/F`）**，请在「系统设置 → 隐私与安全性 → 辅助功能」中允许 MoyuPals。

## 更新

**已经装过的不用重新下载。** 摸鱼搭子启动 30 秒后会检查一次新版本，之后每 6 小时再检查一次。有新版本时，猫会冒气泡提醒你，托盘菜单里也会出现「✨ 更新到 vX.Y.Z」。点一下就会自动下载、校验签名、安装并重启。

用 Scoop 装的同学运行 `scoop update moyupals`。

## 九只猫，右键随时换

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

## 先试这几个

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
| 钓鱼 | 猫走到窗口顶上的角落，圆滚滚地坐稳、微侧身朝外，用两只小前爪捧住鱼竿伸出窗外，尾巴在身后自然卷起轻摇，像坐在码头边钓鱼。浮漂一沉，它猛地扬竿：多半钓到一条小鱼干，从头顶甩到身后，起身转过去就吃；偶尔钓上来一只 bug，落在它爪边，它低头一看，嫌弃地拨回水里。等鱼的时候点一下浮漂，你就是那条鱼，它扑空后会回头瞪你。 |
| 推水杯 | 猫跳上窗口顶端，走到水杯旁盯着你，一爪一爪慢慢推。杯子掉下去摔碎后，它会趴在窗沿往下看。 |
| 液体猫 | 地上掉下来一个纸箱，猫闻一闻就钻进去，只露出耳朵和眼睛。去戳纸箱，它会顶开箱盖拍你的光标，然后装死。 |
| 举爪吓唬 | 猫走到当前窗口的右上角，把爪子悬在 × 上方，一边看你一边作势要按。鼠标一靠近，它就收爪假装舔毛。它不会真的点下去。 |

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
| 想安静工作 | 「专注时安静」默认开启。菜单里还能调大小和声音，点右上角的眼睛可以先把猫收起来。 |

## 它在电脑上会读取什么

所有反应都在本机计算：鼠标位置、前台窗口的位置，以及键盘按了几下、是不是回车或退格。**不会记录你按了哪些字。** 性格数值和设置只保存在你自己的电脑上。自动更新只从本项目的 GitHub Releases 下载，安装前会校验发布签名。

## 从源码运行

前端是 TypeScript + Vite + Canvas，桌面外壳是 Tauri 2 + Rust。只想在浏览器里看猫，装好 Node.js 22 即可：

```sh
npm ci
npm run dev
```

然后打开 `http://127.0.0.1:1420`。构建桌面版还需要 Rust 与各平台工具链：

- **Windows**：Rust、MSVC C++ 构建工具和 WebView2，准备好后运行 `npm run tauri:dev` 或 `npm run tauri:build`。
- **macOS**：Rust（通用包需 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`）和 Xcode Command Line Tools，运行 `npm run tauri:dev` 或 `npx tauri build --target universal-apple-darwin`（也可在 GitHub Actions 中手动触发 `Build macOS` 工作流直接打包 `.dmg`）。

更多内容见 [玩法与开发手册](docs/GUIDE.md) · [发版与自动更新](RELEASING.md) · [更新日志](CHANGELOG.md)

## 作者与许可

由 Mach 制作。原创代码和文档使用 [MIT](LICENSE) 许可。猫叫与动作音效保留录音作者署名，随包字体沿用 SIL Open Font License，详见 [第三方许可](THIRD-PARTY-NOTICES.md) 和 [逐条音效署名](public/sumi-sound-credits.txt)。转发或打包时请一并保留。
