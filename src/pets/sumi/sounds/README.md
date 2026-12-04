# 墨丸的录音

`bank/` 收录 52 个单声道 AAC (`.m4a`) 片段，覆盖 23 个动作音效与 1 个呼噜循环。都随桌面版分发，播放时无需联网。[录音来源和许可](../../../../public/sumi-sound-credits.txt) 同时随包提供。

## 换成自己的录音

把文件放在本 README 同级目录，保留 `bank/` 里的原文件。比如 `meow.wav` 和 `meow_2.wav` 会一起取代内置的普通喵叫，`purr.ogg` 取代呼噜。重新构建桌面版后生效，开发服务器也可以用来试听。同一动作的录音会轮换，多个片段时相邻两次会选不同片段。自定义文件无法解码时会尝试内置版本。

可用名字为 `greet`、`meow`、`question`、`happy`、`annoyed`、`hiss`、`yowl`、`complain`、`chatter`、`yawn`、`snore`、`jump`、`land`、`step`、`tap`、`lick`、`crunch`、`swat`、`skid`、`jingle`、`sparkle`、`babble`、`pop`、`purr`。可用扩展名为 mp3、ogg、wav、m4a、webm，变体在名字后加 `_2` 或 `-2` 等数字。

录单次动作时，尽量让声响靠近文件开头，保留自然的尾音。呼噜文件会整段循环，首尾需要接得上。音效板可在开发服务器的 `/sounds.html` 打开。
