@echo off
setlocal
cd /d "%~dp0"
title 摸鱼搭子 启动器
set "EXE=src-tauri\target\release\MoyuPals.exe"
set "FIND=%SystemRoot%\System32\find.exe"
set "WAIT=%SystemRoot%\System32\timeout.exe"

rem ── 改名前的旧版本 DeskPals 若还在运行，先关掉，避免桌面上出现两只 ──
call :stop DeskPals.exe

rem ── 判断是否需要重新编译：exe 不存在，或源码比 exe 新 ──
set "STALE=1"
if exist "%EXE%" (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=(Get-Item '%EXE%').LastWriteTime; $n=Get-ChildItem 'src','public','src-tauri\src','index.html','panel.html','overlay.html','vite.config.ts','src-tauri\tauri.conf.json','src-tauri\Cargo.toml','src-tauri\build.rs','src-tauri\icons','src-tauri\capabilities' -Recurse -File | Where-Object { $_.LastWriteTime -gt $t } | Select-Object -First 1; if ($n) { exit 1 } else { exit 0 }"
  if not errorlevel 1 set "STALE=0"
)

if "%STALE%"=="0" goto fresh

rem ── 有更新：先关掉正在运行的旧版本，再重新编译 ──
call :stop MoyuPals.exe
if exist "%EXE%" (
  echo 检测到代码有更新，正在重新编译，大约 1~2 分钟……
) else (
  echo 首次启动需要编译，大约 3~5 分钟，之后就能秒开。
)
echo.
where npm >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有找到 Node.js，请先安装：https://nodejs.org
  goto fail
)
where cargo >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有找到 Rust，请先安装：https://rustup.rs
  goto fail
)
if not exist "node_modules" (
  echo 正在安装依赖……
  call npm install
  if errorlevel 1 goto fail
)
call npm run tauri -- build --no-bundle
if errorlevel 1 goto fail
goto launch

:fresh
rem ── 已是最新：正在运行就不重复启动 ──
call :running MoyuPals.exe
if errorlevel 1 goto launch
echo 摸鱼搭子已经在运行啦。
echo 点击任务栏右下角的「小爪子按小鱼」托盘图标，或右键桌宠，即可打开菜单。
ping -n 6 127.0.0.1 >nul
exit /b 0

:launch
echo.
echo 正在启动摸鱼搭子……
start "" "%EXE%"
ping -n 4 127.0.0.1 >nul
call :running MoyuPals.exe
if errorlevel 1 (
  echo [错误] 摸鱼搭子没能启动起来。
  goto fail
)
echo 启动成功！桌宠会出现在任务栏上方；点击右下角托盘里的小爪子图标可以打开菜单。
ping -n 6 127.0.0.1 >nul
exit /b 0

:fail
echo.
echo 启动失败，请把这个窗口的内容截图发给开发者。
pause
exit /b 1

rem ── 子程序：进程是否在运行（errorlevel 0 = 在运行）──
:running
tasklist /FI "IMAGENAME eq %~1" 2>nul | "%FIND%" /I "%~1" >nul
exit /b %errorlevel%

rem ── 子程序：关闭某个进程（先礼貌关闭，再强制）──
:stop
call :running %~1
if errorlevel 1 exit /b 0
echo 正在关闭旧版本 %~1 ……
taskkill /IM %~1 >nul 2>nul
ping -n 3 127.0.0.1 >nul
taskkill /F /IM %~1 >nul 2>nul
exit /b 0
