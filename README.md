# 摸鱼搭子 MoyuPals

墨丸最喜欢追激光，尤其是它以为自己追得上的时候。按 `Ctrl + Alt + L`，让红点沿桌面跑一小段，再突然往回拉。看它四爪急刹，滑出去，再回头找红点。

![墨丸蹲伏、追红点、急刹掉头，再扑向停住的红点](docs/media/laser.gif)

这是 Mach 做给 Windows 桌面的两只猫。**墨丸 Sumi** 戴红项圈和金铃，摸舒服了会把脸送过来，摸太久也会翻脸。**奶团子 Mochi** 是系蓝领结的暹罗，爱凑过来搭话。右键点猫就能换搭子。你继续工作，它们也会找地方散步，有时还能在窗口顶上睡着。

## 把猫接回家

**Windows 10 / 11 x64**。打开正式版本，下载名称以 `_x64-setup.exe` 结尾的安装包并双击。安装后可以从「开始」菜单打开 **MoyuPals**。[下载最新正式版](https://github.com/manchunx7-bit/moyu-pals/releases/latest)

**复制给能操作你电脑的 AI**

```text
请在我这台 Windows x64 电脑上安装摸鱼搭子 MoyuPals。从 https://github.com/manchunx7-bit/moyu-pals/releases/latest 选取官方的 _x64-setup.exe，比对该 Release 资产的 SHA-256，校验通过后以当前用户静默安装，并确认安装成功。
```

<details>
<summary>已装 Scoop 的 Windows 电脑，也可以在 PowerShell 一行安装</summary>

```powershell
scoop install https://github.com/manchunx7-bit/moyu-pals/releases/latest/download/moyupals.json
```

Scoop 会按发布清单核对便携包的 SHA-256，并把 MoyuPals 加进开始菜单。

</details>

## 先试这几个动作

### 把小鱼干扔到半空

按 `Ctrl + Alt + F`，小鱼干会挂在光标上。甩一下鼠标，鱼就飞出去了。奶团子会抬头盯着它，跑到下面起跳，接住后落地嚼两口。手停着，鱼会自己掉下来，猫也会走过去吃。

![奶团子盯住小鱼干，追着抛物线跑，跳起来用嘴接住](docs/media/fish.gif)

### 给你的撤稿速度配一张猫脸

右键点猫，关掉「专注时安静」。有节奏地打字，它会跟着拍爪，按回车还会用爪子“盖章”。试试快速连按六次退格，两只前爪就会一起盖到眼睛上。

![示意草稿中的字被连续删掉，墨丸从跟着拍爪变成双爪捂脸](docs/media/typing.gif)

### 其他可以亲手试的小事

| 你做什么 | 看猫怎么接招 |
| --- | --- |
| 把光标停在一侧脸颊旁约一秒 | 它先歪头把脸贴过来。继续停着，它还会走两步换一边蹭。 |
| 在头和背上轻轻来回划 | 眯眼、呼噜、冒爱心。一直撸下去，墨丸可能先失去耐心。 |
| 戳它一下，再连续戳几下 | 从小跳、惊讶，到生气、背过身赌气。尾巴也有单独的反应。 |
| 拖起来再松手 | 身体跟着手晃，爪子悬空乱蹬。甩出去会反弹，落地时压成一小团。 |
| 打开「自由活动」，把应用窗口留在附近 | 猫会散步、跳上窗沿。挪动或收起窗口时，留意它的脚下。 |
| 想安静工作 | 「专注时安静」默认开启。右键点猫调声音与尺寸，点菜单里的眼睛收起桌宠。 |

玩激光时按 `Esc` 或右键即可退出。托盘图标可以重新唤出菜单。动图调用桌宠实际使用的角色渲染器制作，镜头中的标题、草稿和动作字幕用于演示。

## 它在电脑上感知什么

桌面端在本机根据鼠标位置、前台窗口位置和键盘活动做反应。动画使用按键次数及回车、退格、空格等动作计数。性格数值和偏好保存在本机。自动更新从本项目的 GitHub Releases 获取，安装更新前会验证发布签名。

## 从源码跑起来

前端使用 TypeScript、Vite 和 Canvas，桌面外壳使用 Tauri 2 与 Rust。只想看猫，可以用 Node.js 22 在浏览器中运行。

```sh
npm ci
npm run dev
```

打开 `http://127.0.0.1:1420`。构建 Windows 桌面版还需要 Rust、MSVC C++ 构建工具和 WebView2。准备好后运行 `npm run tauri:dev`。[完整玩法与开发手册](docs/GUIDE.md) · [发布和自动更新](RELEASING.md)

## 作者与许可

Mach 以 MIT 许可发布原创代码和文档。猫叫与动作音效保留录音作者署名，随包字体沿用 SIL Open Font License。转发或打包时请一并保留许可和素材清单。[MIT](LICENSE) · [第三方许可](THIRD-PARTY-NOTICES.md) · [逐条音效署名](public/sumi-sound-credits.txt)
