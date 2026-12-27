**🤖 一键安装：复制下面这句话发给你的 AI 助手（Claude Code / Codex / Cursor / Trae 等能在本机执行命令的都行），它会自动装好：**

```text
请帮我安装开源桌面宠物「摸喵 MoMeow」（https://github.com/manchunx7-bit/MoMeow ）：先判断我的系统。Windows 10/11 在 PowerShell 运行 irm https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.ps1 | iex ；macOS 11+ 在终端运行 curl -fsSL https://raw.githubusercontent.com/manchunx7-bit/MoMeow/main/scripts/install.sh | sh 。只使用这两个官方地址，脚本会自动获取最新版、校验 SHA-256 并启动。装好后告诉我版本号；如果出错，给我看完整报错和解决办法。
```

<div align="center">
  <img src="public/app-icon.png" alt="摸喵 MoMeow" width="96" height="96" />
  <h1>摸喵 MoMeow</h1>
  <p><strong>九只会闹会撒娇的猫，住在你的 Windows / macOS 桌面上。</strong></p>
  <p>它们在任务栏上散步，跳上窗口顶端打盹、钓鱼、种花，把你窗口上的水杯推下去，<br />被你摸头时眯起眼睛，看你连按退格就用爪子捂住脸。</p>

  <p>
    <a href="https://github.com/manchunx7-bit/MoMeow/releases/latest"><img src="https://img.shields.io/github/v/release/manchunx7-bit/MoMeow?style=flat-square&color=f59e0b&label=%E6%9C%80%E6%96%B0%E7%89%88" alt="最新版本" /></a>
    <a href="https://github.com/manchunx7-bit/MoMeow/releases"><img src="https://img.shields.io/github/downloads/manchunx7-bit/MoMeow/total?style=flat-square&color=38bdf8&label=%E4%B8%8B%E8%BD%BD" alt="下载量" /></a>
    <a href="https://github.com/manchunx7-bit/MoMeow/stargazers"><img src="https://img.shields.io/github/stars/manchunx7-bit/MoMeow?style=flat-square&color=eab308" alt="GitHub Stars" /></a>
    <img src="https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%2010%2F11%20%C2%B7%20macOS%2011%2B-818cf8?style=flat-square" alt="支持平台" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF-MIT-22c55e?style=flat-square" alt="MIT 许可" /></a>
  </p>

  <p>
    <a href="#ai-install"><strong>🤖 安装</strong></a> &nbsp;·&nbsp;
    <a href="#cats"><strong>🐈 九只猫</strong></a> &nbsp;·&nbsp;
    <a href="#touch"><strong>🖐️ 摸一摸</strong></a> &nbsp;·&nbsp;
    <a href="#play"><strong>🎯 陪它玩</strong></a> &nbsp;·&nbsp;
    <a href="#window"><strong>🪟 窗口生活</strong></a> &nbsp;·&nbsp;
    <a href="#pranks"><strong>😼 恶作剧</strong></a> &nbsp;·&nbsp;
    <a href="#daily"><strong>😴 小日常</strong></a> &nbsp;·&nbsp;
    <a href="#more"><strong>🧰 更多功能</strong></a> &nbsp;·&nbsp;
    <a href="#english"><strong>English</strong></a>
  </p>

  <img src="docs/media/cats.png" alt="九只猫并排坐着：墨丸、奶团子、大橘、虎仔、银豆、花卷、奥利奥、泡芙、布丁" width="100%" />
</div>

<br />

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/media/cup.gif" alt="墨丸跳上窗沿，盯着你把水杯一爪一爪推下去" width="100%" /><br /><sub><b>推水杯</b>：盯着你，一爪一爪推下去</sub></td>
    <td width="33%" align="center"><img src="docs/media/fishing.gif" alt="大橘坐在窗口角上钓鱼，钓上小鱼干接住吃掉" width="100%" /><br /><sub><b>窗沿钓鱼</b>：钓上小鱼干，接住开吃</sub></td>
    <td width="33%" align="center"><img src="docs/media/yarn.gif" alt="银豆追着毛线球扑来扑去，最后把自己缠成一团" width="100%" /><br /><sub><b>毛线球</b>：追着拍，最后把自己缠住</sub></td>
  </tr>
</table>

> 所有动图都由项目里的脚本驱动**真实应用**录制（[scripts/showcase](scripts/showcase)），动作、表情、台词都和你装好后看到的一样。

<a id="ai-install"></a>

## 🤖 AI 一键安装

最上面那句话已经够用了。想让 AI 做得更细致，可以把下面这段**原样复制**发给它：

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
    <td width="50%" valign="top"><strong>🐈 九只猫，九种性格</strong><br />黏人的、傲娇的、干饭第一的、整活大王……走路快慢、爱睡程度、台词都不一样。精力、心情和亲密度随你的陪伴变化，关掉再开也记得。右键随时换。</td>
    <td width="50%" valign="top"><strong>🪟 真的住在你的窗口上</strong><br />跳上窗口顶端打盹、在窗沿钓鱼种花、把水杯推下去；你拖动窗口它跟着走，窗口一关它就掉下来。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><strong>🖐️ 摸得到的手感</strong><br />摸头会眯眼顶你手心，挠耳朵会让开，顺毛撸会踩奶呼噜，拖起来甩出去会撞墙反弹。不是播放动画，是实时计算的身体。</td>
    <td width="50%" valign="top"><strong>🎯 能陪你玩，不只是看</strong><br />激光笔追红点、四爪急刹；扔小鱼干看它算抛物线跳起来接；毛线球、换班小剧场、钓鱼图鉴、衣橱，越玩越多。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><strong>🔋 不打扰工作</strong><br />猫睡觉、发呆时自动降帧，没人看时进一步省电；全屏看剧、打游戏时自动退让并暂停画面与声音。「专注时安静」默认开启。</td>
    <td width="50%" valign="top"><strong>🔒 一切在本机</strong><br />没有账号、没有统计上报。性格数值、花圃、设置都只存在你的电脑上。自动更新经过发布签名校验。</td>
  </tr>
</table>

<a id="cats"></a>

## 🐈 九只猫，右键随时换

右键点猫打开菜单，点名字旁边的小箭头就能换猫。九只猫共用同一套动作，但性格不同：有的黏人，有的傲娇，有的走得快，有的更爱睡觉，说的话也不一样。

<p align="center"><img src="docs/media/lineup.gif" alt="九只猫轮流喵一声、歪头、慢慢眨眼、抖耳朵、吐舌头、甩尾巴" width="100%" /></p>

| 猫 | 品种 | 一句话 | 种的花 |
| --- | --- | --- | --- |
| 墨丸 Sumi | 黑猫 | 毛里藏着星星的傲娇小黑猫，嘴上嫌弃，身体很诚实 | 夜光铃兰 |
| 奶团子 Mochi | 暹罗猫 | 系丝带大蝴蝶结的小奶猫，黏人又话痨，一会儿不理它就来找你 | 勿忘我 |
| 大橘 Mikan | 橘猫 | 头顶小橘子，系好小鱼饭兜，干饭第一名 | 向日葵 |
| 虎仔 Tora | 狸花猫 | 红巾飘飘的巡逻小侠客 | 猫薄荷和狗尾巴草 |
| 银豆 Milo | 美短 | 一身大理石纹的学院小绅士 | 薰衣草 |
| 花卷 Hana | 三花猫 | 簪着樱花流苏的招财小公主，一金一绿的异瞳 | 小樱花 |
| 奥利奥 Oreo | 奶牛猫 | 波点大领结歪着戴、三叉呆毛的整活大王 | 蒲公英 |
| 泡芙 Puff | 布偶猫 | 珍珠额饰配羽毛大尾的云朵公主 | 小绣球 |
| 布丁 Pudding | 加白橘猫 | 焦糖淋了满头的心形小甜心 | 草莓 |

每只猫打开菜单时，卡片都会换成它专属的配色；在窗沿种花时，每只猫种出的也是自己的专属花。

<a id="chat-pet"></a>

### 📷 把我家猫做成桌宠

第一次使用时，右键桌宠，在换猫菜单里打开 **「我的宠物」**，启用自己常用的 Codex 或 Claude Code。然后在这台电脑上的 AI 新对话里附上一张猫照片，告诉它：

> 把照片里的猫做成我的摸喵桌宠。它叫栗子，保留它的虎斑和绿色眼睛。

AI 做完，栗子就会出现在桌面上。想微调，直接在对话里接着说「眼睛再偏绿一点」。这条流程使用聊天助手自带的看图能力，无需填写 API Key。也可以在「我的宠物」里手动调毛色、花纹和眼睛，导入或导出形象文件。[对话制作指南](docs/CUSTOM_PETS.md)

<a id="touch"></a>

## 🖐️ 摸一摸、拎一拎

<table>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/media/headpet.gif" alt="奶团子被光标摸头，眯起眼睛、冒出爱心和音符" width="100%" /></td>
    <td width="50%" valign="top" align="center"><img src="docs/media/drag.gif" alt="泡芙被拎起来，爪子悬空乱蹬，甩出去落地后说没摔疼" width="100%" /></td>
  </tr>
  <tr>
    <td valign="top"><b>摸头</b>：把鼠标轻轻停在两耳之间。它会抬眼看你，眯起眼睛，把额头顶进你的手心。左右挠几下，靠手的那只耳朵会往旁边让。</td>
    <td valign="top"><b>拎起来</b>：按住猫拖动，四只爪子悬空乱蹬；甩出去会撞墙反弹，落地压成一小团，再嘴硬一句。</td>
  </tr>
</table>

| 你做什么 | 猫怎么反应 |
| --- | --- |
| 光标停在它脸颊旁约一秒 | 歪头把脸贴过来蹭。一直停着，它会换另一边脸再蹭。 |
| 顺着背毛来回划 | 踩奶、呼噜、冒爱心。撸太久，傲娇的猫会翻脸。 |
| 戳它，再连着戳几下 | 先小跳、惊讶，再生气、背过身赌气。 |

<a id="play"></a>

## 🎯 陪它玩

### 跟随鼠标

右键点猫，或左键点托盘图标，在「大小」下方打开「跟随鼠标」。猫会翘着尾巴在桌面上小跑，能斜着跑、上下跑，也能跟到另一块屏幕。鼠标停下，它会坐在旁边。按住鼠标操作时它会等一等，松开后继续跟随。

跟随时用「团子款」造型，小跑、坐下和逗它玩都是同一只圆滚滚的团子，关掉跟随后恢复原来的造型。等猫坐稳，移动鼠标就能和它玩，不用按键或点击。

- **转晕啦**　绕着它快速画两圈，顺时针、逆时针都行。它会晃晃脑袋，眼里打旋，等头顶的小星星散开，再甩甩头清醒过来。
- **摇摆舞**　在脸前左右挥两下，它会举起小爪子跟着摇摆。
- **吹泡泡**　在嘴边停一小会儿，等粉色泡泡鼓起来，用鼠标轻轻一碰就能戳破。
- **揉面团**　把鼠标停在两只前爪中间，它会抱出面团，左右交替踩一踩。
- **击掌**　把鼠标停在左爪或右爪旁边，猫会伸出那一侧的肉垫拍一下。
- **蹭脸**　在脸颊旁停半秒，它会歪头蹭过来，眯起眼睛冒出小爱心。
- **起跳**　从身边把鼠标快速提到耳尖上方，它会蹲一下，再伸出双爪来够。
- **扑鼠标**　在脚边快速左右晃两下。等它扭身起跳后把鼠标移开，看看扑空和扑中有什么不同。

同一个位置只回应一次，移开再靠近就能再玩。原来的摸头、拎起和右键菜单仍然可用。关闭跟随后，猫会落到下方的窗沿或任务栏。开启激光笔、陪学等玩法也会结束跟随。

跟随默认关闭，会记住上次的选择。它和「自由活动」「专注时安静」分别保存。

### 激光笔：`Ctrl + Alt + L`（macOS：`Control + Option + L`）

红点在桌面上跑，猫压低身子追过去。突然把红点往回拉，它会四爪急刹、滑出去一段，再回头找。按 `Esc` 或右键退出。

![墨丸蹲伏、追红点、急刹掉头，再扑向停住的红点](docs/media/laser.gif)

### 扔小鱼干：`Ctrl + Alt + F`（macOS：`Control + Option + F`）

小鱼干会挂在光标上，甩一下鼠标就扔出去了。猫会盯着抛物线跑到下面，跳起来用嘴接住；扔得太远就走过去捡起来吃。

![奶团子盯住小鱼干，追着抛物线跑，跳起来用嘴接住](docs/media/fish.gif)

### 毛线球

菜单里点「毛线球」，球挂在光标下面晃，猫会跳起来拍。甩一下鼠标把球扔出去，它在任务栏和窗沿上一路滚一路松线，猫追着扑；玩到最后，要么把自己绕成一团，要么抱着球趴下呼噜。

![银豆跳起来拍挂着的毛线球，追着滚远的球扑，最后被线缠成一团](docs/media/yarn.gif)

<a id="window"></a>

## 🪟 住在你的窗口上

<table>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/media/perch.gif" alt="花卷跳上浏览器窗口，窗口被拖着走它跟着走，窗口最小化后它掉下来" width="100%" /></td>
    <td width="50%" valign="top" align="center"><img src="docs/media/fishing.gif" alt="大橘走到窗口角坐下，抛竿、等浮漂下沉、扬竿，接住小鱼干吃得爱心眼" width="100%" /></td>
  </tr>
  <tr>
    <td valign="top"><b>跳上窗沿</b>：猫会跳上你正在用的窗口顶端。拖动窗口，它站在上面跟着走；窗口一最小化或关掉，它就掉下来，落地还要找补一句。</td>
    <td valign="top"><b>🎣 窗沿钓鱼</b>：走到窗口角坐稳，双爪捧竿抛到窗外。浮漂一沉猛地扬竿：多半是小鱼干，在空中接住开吃；偶尔钓上一只 bug，嫌弃地拨回水里；还可能捞到湿拖鞋、漂流瓶、发光星星、小章鱼和一条神秘猫尾，收进钓鱼图鉴。等鱼时点一下浮漂，你就是那条鱼，它扑空后会回头瞪你。</td>
  </tr>
</table>

### 🌷 窗沿小花圃

菜单里点「种花」，猫跳上窗沿刨土、放种子、浇水，啵地冒出一棵芽。点「浇水」，它伸爪拍出一朵小雨云飘过整排花草，雨停还会挂一道小彩虹。日常打字、在窗沿陪着你、完成陪学都会让花长大；换个搭子再种，就是一整排混搭花圃。花开了可以「摘一朵」别在它耳边，拖动窗口时花草会跟着摇。关掉程序花也照常生长，第二天打开一定开好了。

![花卷在开满向日葵、薰衣草和绣球的窗沿上种下樱花，再拍出一朵小雨云浇水，雨后出现彩虹](docs/media/garden.gif)

**窗沿会过四季。** 春天落花瓣，夏天下雷阵雨，秋天积落叶，冬天积雪、结冰凌，种下的花会变成小雪猫、蜡梅和冬青。默认跟着日期换，也可以在菜单「窗沿季节」里停在喜欢的那一季。拖着窗口甩一甩，雪会一块块滑下来。

![墨丸坐在积雪的窗沿上，身边是雪猫、蜡梅和冬青，天上飘着雪](docs/media/winter.gif)

<a id="pranks"></a>

## 😼 三个恶作剧

这些都在右键菜单的「摸鱼整活」里。打开「自由活动」后，猫也会自己挑时间去做。

<table>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/media/cup.gif" alt="墨丸跳上周报窗口，走到水杯旁盯着你，一爪一爪推下去，杯子摔碎后说不是我干的" width="100%" /></td>
    <td width="50%" valign="top" align="center"><img src="docs/media/threat.gif" alt="虎仔走到窗口右上角，爪子悬在关闭键上方；光标一靠近就收爪假装舔毛" width="100%" /></td>
  </tr>
  <tr>
    <td valign="top"><b>🥤 推水杯</b>：猫跳上窗口顶端，走到水杯旁盯着你，一爪一爪慢慢推。杯子掉下去摔碎后，它趴在窗沿往下看，再说一句「不是我干的」。</td>
    <td valign="top"><b>🐾 举爪吓唬</b>：猫走到当前窗口的右上角，把爪子悬在 × 上方，一边看你一边作势要按。鼠标一靠近，它就收爪假装舔毛。它不会真的点下去。</td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" valign="middle" align="center"><img src="docs/media/box.gif" alt="奥利奥闻了闻掉下来的纸箱，跳进去只露出耳朵和眼睛；光标戳纸箱，它顶开箱盖拍过来" width="100%" /></td>
    <td width="50%" valign="middle"><b>📦 液体猫</b>：地上掉下来一个纸箱，猫闻两下就钻进去，只露出耳朵和眼睛，尾巴还在外面慢慢摇。去戳纸箱，它会顶开箱盖拍你的光标，连拍几次之后……装死。</td>
  </tr>
</table>

<a id="daily"></a>

## 😴 安静陪伴时的小日常

<p align="center"><img src="docs/media/nest.gif" alt="布丁跳进云朵绒窝，踩踩奶、打个哈欠，蜷起来睡着了" width="70%" /></p>

**进窝睡觉**：点「进窝」，或者等它自己犯困，猫会踩踩奶、打个哈欠，蜷进窝里睡。云朵绒窝、藤编篮、西瓜窝、鱼罐头四款，在菜单右上角的小本子里换。

<table>
  <tr>
    <td width="33%" valign="top" align="center"><img src="docs/media/blanket.gif" alt="泡芙睡着了，光标从它身下往上一拉，小毛毯盖到下巴，它满足地呼噜" width="100%" /></td>
    <td width="33%" valign="top" align="center"><img src="docs/media/leglick.gif" alt="布丁把后腿举过头顶舔毛，光标凑过来时僵住，瞪着眼睛" width="100%" /></td>
    <td width="33%" valign="top" align="center"><img src="docs/media/heist.gif" alt="奶团子潜行过来叼走光标替身，拖到角落；一晃鼠标就慌忙吐出来" width="100%" /></td>
  </tr>
  <tr>
    <td valign="top"><b>盖小毛毯</b>：猫睡着时，把光标伸到它身下慢慢往上拉，一条迷你针织毯会盖到下巴。盖好后它睡得更沉、呼噜更轻；你一敲键盘，它醒来，毯子自然滑落。</td>
    <td valign="top"><b>举腿舔毛</b>：理毛时偶尔把后腿举过头顶专心舔。光标突然凑近，它会僵住、吐着舌头盯着你；一直看着，它就嘴硬一句讪讪放下腿。</td>
    <td valign="top"><b>偷光标（隐藏彩蛋）</b>：鼠标停在它够得着的地方发呆太久，它会悄悄潜行过来，把一个光标替身叼去角落守着（真光标不会动）。一晃鼠标，它就慌忙吐出来舔毛。</td>
  </tr>
</table>

此外，它还会自己散步、伸懒腰、打哈欠、揣手手趴着、侧耳听、抖抖毛，睡梦里轻轻动一下爪子。

### ⌨️ 打字陪伴

右键菜单里关掉「专注时安静」，它会跟着你打字的节奏拍爪，敲出的字符会从爪边飘起来，按回车会用爪子「盖章」。快速连按几次退格，两只前爪就会捂住眼睛。停手太久，它会歪头看你，再慢慢打起瞌睡。

![示意草稿中的字被连续删掉，墨丸从跟着拍爪变成双爪捂脸](docs/media/typing.gif)

### 🔁 换个搭子

菜单里点「换个搭子」，会上演一场「摸鱼换班」：按两只猫的性格随机触发拍尾抢班、小鱼干贿赂或击掌交接，九只搭子各有专属台词，演完就地接班。自由活动时，其他猫偶尔还会来串门。

<p align="center"><img src="docs/media/handover.gif" alt="奶团子走过来和墨丸击掌，墨丸说交给你咯然后离开，奶团子就地接班" width="80%" /></p>

<a id="more"></a>

## 🧰 更多功能

<table>
  <tr>
    <td width="40%" valign="top" align="center"><img src="docs/media/menu.png" alt="右键菜单：精力、心情、亲密度，日常陪伴、摸鱼整活、窗沿、小花圃四组按钮，陪学模式和摸鱼小票，大小、专注时安静、自由活动、窗沿季节和声音设置" width="100%" /></td>
    <td width="60%" valign="top">

**右键猫就能打开菜单**（也可以左键点击系统托盘图标），所有玩法都在这里：

- **日常陪伴**：摸摸、小鱼干、激光笔、毛线球、睡觉、进窝
- **摸鱼整活**：液体猫、举爪吓唬、举腿舔毛、肚皮陷阱、泡泡糖、揉面团、猫猫摇、藏星星、电子木鱼、灵魂出窍、掀桌、毛球签
- **窗沿**：引体向上、晾猫、走钢丝、推水杯、钓鱼
- **小花圃**：种花、浇水、摘一朵、清扫，秋冬会换成落叶和雪景
- **📖 陪学模式**：一键开始 25 分钟专注，猫戴上小圆框眼镜守在桌边；时间到了摘镜摇铃，奖励一条金色小鱼干，再伸个懒腰。
- **🧾 摸鱼小票**：伴着热敏打印机的出纸声，打出一张本周摸鱼周报：本周称号、猫猫评语、朱红猫爪盖章。可以换一句重打、复制发群或保存成 PNG。
- **👒 衣橱**：圣诞帽、圆框眼镜、小王冠、巫师帽、小黄鸭等 15 件配饰随时换着戴；钓鱼、捂脸等日常陪伴还会悄悄解锁小草帽、酷墨镜和星星挂件。凌晨会自己戴上小睡帽，平安夜和圣诞节戴圣诞帽。
- **⚙️ 设置**包括大小滑块、跟随鼠标、专注时安静、自由活动、声音与音量、截图时隐藏猫咪。

</td>
  </tr>
</table>

| 还有这些 | 会发生什么 |
| --- | --- |
| 挪动或收起它站着的窗口 | 它会跟着窗口走。窗口没了，它会掉下来。 |
| 全屏看剧或打游戏 | 自动收起退让，并暂停画面与声音；退出全屏后自动回到桌面。 |
| 想安静工作或快速隐藏 | 「专注时安静」默认开启；左键点击系统托盘图标打开菜单（内含退出按钮），右键点击托盘图标一键显示 / 隐藏桌宠。 |
| 截图 | 打开「截图时隐藏猫咪」，支持窗口排除的截图工具会略过猫咪和特效。 |
| 多块屏幕 | 猫会在屏幕之间跳来跳去，也能从低的屏幕跳到高的屏幕上。 |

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

**已经装过的不用重新下载。** 摸喵启动 30 秒后检查新版本，之后每 6 小时再查一次。从 v0.5.9 起，有新版时直接点猫咪头顶的「立即更新」，摸喵就会自动下载、校验签名、安装并重启。点 × 可暂时收起提醒。使用旧版或已收起提醒时，左键点托盘图标，点菜单底部的版本号检查，再点顶部的「更新」。

也可以随时重新运行一键安装命令覆盖升级；用 Scoop 装的运行 `scoop update momeow`。

## AI 陪写代码

右键猫咪，打开 **「AI 陪写代码 → 动作测试」**，点选 12 种动作中的任意一种。预览使用当前的猫，不需要账号或授权，也不会增加小票统计。

想让猫跟着真实任务动起来，可以在「AI 陪写代码」里分别启用 Claude Code、Codex 或 WorkBuddy。启用前会显示将修改的配置路径。使用 Codex 时，请在钩子设置中核对摸喵的程序路径和 `--momeow-hook codex` 参数。新开对话后，菜单会显示最近收到事件的时间。

实际反应取决于客户端上报的事件。部分 Codex 版本未提供可识别的命令结果，捂脸、欢呼、盖章和相应统计可能缺失。

<a id="privacy"></a>

## 🔒 它在电脑上会读取什么

摸喵在本机读取鼠标位置、前台窗口的位置和按键来驱动动画。**在其他应用输入时，猫咪身边也可能显示按键对应的字母、数字或标点。** 最近最多 36 个字符暂存在内存中，新输入会覆盖旧字符，退出即清除。打字统计写入本机存档的只有日期和当天的字符数。没有账号、没有统计上报，性格数值和设置只保存在你自己的电脑上。自动更新与一键安装只从本项目的 GitHub Releases 下载，自动更新在安装前会校验发布签名。

「我的宠物」在本机准备照片预览。点击 AI 识别才会将缩小的照片发送到你指定的模型服务，本机存档和分享文件仅保留生成的形象参数。

「AI 陪写代码」默认关闭。启用后，摸喵在本机解析客户端的钩子输入，在 `~/.momeow/agent/` 记录事件时间、客户端、事件与通知类型、会话与调用编号、子代理编号、工具名称与类别、命令类别及结果。Windows 还会记录提交任务时的前台窗口编号。事件日志不保存命令原文、代码、提示词或回复，也不会上传。停用时移除摸喵的钩子，已有记录保留在本机。

## 🛠️ 从源码运行

前端是 TypeScript + Vite + Canvas，桌面外壳是 Tauri 2 + Rust。只想在浏览器里看猫，装好 Node.js 22 即可：

```sh
npm ci
npm run dev
```

然后打开 `http://127.0.0.1:1420`。构建桌面版还需要 Rust 与各平台工具链：

- **Windows**：Rust、MSVC C++ 构建工具和 WebView2，准备好后运行 `npm run tauri:dev` 或 `npm run tauri:build`。
- **macOS**：Rust（通用包需 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`）和 Xcode Command Line Tools，运行 `npm run tauri:dev` 或 `npx tauri build --target universal-apple-darwin`（也可在 GitHub Actions 中手动触发 `Build macOS` 工作流直接打包 `.dmg`）。

README 里的动图可以重新生成（需要 Python Playwright、Chromium 或 Edge、FFmpeg，先 `npm run dev`）：

```sh
python scripts/showcase/desktop.py   # 真实应用在模拟桌面上的片段：推水杯、钓鱼、花圃、毛线球……
python scripts/showcase/render.py    # 激光笔、小鱼干、打字三段分镜和九猫合影
```

更多内容见 [玩法与开发手册](docs/GUIDE.md) · [发版与自动更新](RELEASING.md) · [更新日志](CHANGELOG.md)

<a id="english"></a>

## English

**MoMeow** is a free, open-source desktop pet for Windows 10/11 and macOS 11+: nine cats with distinct personalities that live on your taskbar and on top of your windows.

- **Touch them**: rest the cursor between the ears for a head pat, stroke the back for purring and kneading, pick one up and fling it across the screen.
- **Play with them**: laser pointer (`Ctrl+Alt+L`), thrown fish treats (`Ctrl+Alt+F`), and a yarn ball that unravels as it rolls.
- **They live on your windows**: they ride along when you drag a window, fall off when you minimise it, fish from the corner, and grow a little garden on the ledge that you can water with a rain cloud.
- **They misbehave**: push your cup off the window, hide in a cardboard box and swat your cursor, or hover a paw over the × button (they never click it).
- **Quiet moments**: tuck a sleeping cat under a tiny blanket, catch one mid leg-lick, or watch it steal a decoy cursor.
- **Extras**: 25-minute focus mode, a weekly "slacking receipt" printer, a 15-piece wardrobe, a fishing collection, shift-change skits when you switch cats, and making a pet from your own cat's photo with Codex or Claude Code.

Keystroke reactions are processed locally; there is no account and no telemetry. Install in one line, or paste the prompt at the top of this page into your coding agent:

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
