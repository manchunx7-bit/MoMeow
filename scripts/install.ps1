# 摸喵 MoMeow 一键安装（Windows 10 / 11 x64）
#
#   irm https://raw.githubusercontent.com/manchunx7-bit/moyu-pals/main/scripts/install.ps1 | iex
#
# 做的事：查询 GitHub Releases 最新正式版 → 下载 x64 安装包 → 按 GitHub 提供的 SHA-256 校验
# → 关掉正在运行的旧版本 → 静默安装到当前用户目录（无需管理员）→ 启动。
# 可选环境变量：MOMEOW_NO_LAUNCH=1 安装后不自动启动。

& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $repo = 'manchunx7-bit/moyu-pals'

    if (-not [Environment]::Is64BitOperatingSystem) {
        throw '摸喵目前只提供 Windows x64 安装包，当前系统是 32 位。'
    }

    Write-Host '正在查询摸喵最新版本…' -ForegroundColor Cyan
    $tag = $null; $url = $null; $digest = ''
    try {
        $release = Invoke-RestMethod -UseBasicParsing `
            -Uri "https://api.github.com/repos/$repo/releases/latest" `
            -Headers @{ 'User-Agent' = 'MoMeow-Installer'; 'Accept' = 'application/vnd.github+json' }
        $asset = @($release.assets | Where-Object { $_.name -like '*_x64-setup.exe' })[0]
        if ($asset) {
            $tag = $release.tag_name; $url = $asset.browser_download_url; $digest = "$($asset.digest)"
        }
    } catch {
        Write-Host 'GitHub API 暂时不可用（可能是访问频率限制），改用发布清单…'
    }
    if (-not $url) {
        # 自动更新用的发布清单不走 API，没有频率限制。
        $manifest = Invoke-RestMethod -UseBasicParsing -Uri "https://github.com/$repo/releases/latest/download/latest.json"
        $tag = "v$($manifest.version)"
        $url = $manifest.platforms.'windows-x86_64'.url
    }
    if (-not $url) {
        throw "最新版本里没有找到 Windows 安装包，请到 https://github.com/$repo/releases 手动下载。"
    }

    $installer = Join-Path ([IO.Path]::GetTempPath()) ([Uri]$url).Segments[-1]
    Write-Host "下载摸喵 $tag …"
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $installer

    if ($digest -match '^sha256:([0-9a-fA-F]{64})$') {
        $expected = $Matches[1].ToLowerInvariant()
        $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash.ToLowerInvariant()
        if ($actual -ne $expected) {
            Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
            throw "SHA-256 校验失败（期望 $expected，实际 $actual），已删除下载的文件。"
        }
        Write-Host 'SHA-256 校验通过'
    } else {
        Write-Warning '没有拿到这个文件的 SHA-256 校验值，跳过校验（文件仍直接来自本项目的 GitHub Releases）。'
    }

    Get-Process -Name 'MoMeow', 'MoyuPals', 'moyu-pals' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

    Write-Host '正在安装（当前用户，无需管理员权限）…'
    $proc = Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru
    Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
    if ($proc.ExitCode -ne 0) {
        throw "安装程序退出码 $($proc.ExitCode)，安装没有完成。"
    }

    $exe = @(
        foreach ($dir in 'MoMeow', 'MoyuPals', 'moyu-pals') {
            Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA $dir) -Filter '*.exe' -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -notlike 'uninstall*' }
        }
    )[0]

    Write-Host "摸喵 $tag 安装完成！" -ForegroundColor Green
    if ($exe -and $env:MOMEOW_NO_LAUNCH -ne '1') {
        Start-Process -FilePath $exe.FullName
        Write-Host '   猫已经出现在任务栏上方了。右键点猫打开菜单，按 Ctrl+Alt+L 试试激光笔。'
    } elseif (-not $exe) {
        Write-Host '   从「开始」菜单打开 MoMeow 即可。'
    }
    Write-Host '   以后有新版本，猫会冒气泡提醒你一键更新。'
}
