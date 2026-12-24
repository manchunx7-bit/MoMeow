# 墨丸的录音

`bank/` 收录单声道 AAC (`.m4a`) 猫声和动作拟音，随桌面版离线播放。[录音来源和许可](../../../../public/sumi-sound-credits.txt)

## 换成自己的录音

把文件放在本 README 同级目录，保留 `bank/` 里的原文件。比如 `meow.wav` 和 `meow_2.wav` 会一起取代内置的普通喵叫，`purr.ogg` 取代呼噜。重新构建桌面版后生效，开发服务器也可以用来试听。同一动作的录音会轮换，多个片段时相邻两次会选不同片段。自定义文件无法解码时会尝试内置版本。

拆零食袋用 `treatRustle`，催饭用 `foodCall`，摸头时的短颤音用 `mrrp`，发现猎物的短啾用 `preyChirp`，纸箱盖的褶响用 `boxRustle`。每种各有两个内置变体。

其他可用名字为 `greet`、`meow`、`question`、`happy`、`annoyed`、`hiss`、`yowl`、`complain`、`chatter`、`yawn`、`snore`、`jump`、`land`、`step`、`tap`、`lick`、`crunch`、`swat`、`skid`、`jingle`、`sparkle`、`babble`、`pop`、`purr`、`woodfish`、`soul`、`clatter`、`hack`、`cupTap`、`shatter`。可用扩展名为 mp3、ogg、wav、m4a、webm，变体在名字后加 `_2` 或 `-2` 等数字。

录单次动作时，尽量让声响靠近文件开头，保留自然的尾音。呼噜文件会整段循环，首尾需要接得上。音效板可在开发服务器的 `/sounds.html` 打开。
