# 把 OpenCode Go 中转站注册为「登录时自动启动」，并立即在后台启动一次
# 优先用「启动文件夹」（不需要管理员权限），失败再退回计划任务

$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot

$taskName = "OpenCodeGoRelay"
$startupName = "OpenCodeGoRelay.vbs"
$vbs = Join-Path $PSScriptRoot "hidden.vbs"
$startupDir = [Environment]::GetFolderPath("Startup")

Write-Host ""
Write-Host "  ============================================"
Write-Host "    把 OpenCode Go 中转站设为开机自动启动"
Write-Host "  ============================================"
Write-Host ""
Write-Host "  安装目录: $PSScriptRoot"
Write-Host ""

if (-not (Test-Path $vbs)) {
    Write-Host "  [x] 找不到 hidden.vbs，文件不完整。" -ForegroundColor Red
    exit 1
}

# ---- 主方案：启动文件夹（无需管理员） ----
$method = ""
try {
    $startupLink = Join-Path $startupDir $startupName
    # 生成一个小 VBS：登录时以隐藏窗口方式调用 hidden.vbs
    $content = "' OpenCode Go Relay autostart - delete this file to disable.`r`n" +
               "CreateObject(""WScript.Shell"").Run ""wscript.exe """"$vbs"""""", 0, False`r`n"
    Set-Content -LiteralPath $startupLink -Value $content -Encoding ASCII
    Write-Host "  [OK] 已写入启动文件夹: $startupLink" -ForegroundColor Green
    $method = "启动文件夹"
} catch {
    Write-Host "  [!] 写入启动文件夹失败: $($_.Exception.Message)" -ForegroundColor Yellow
}

# ---- 备选：计划任务（需要管理员，失败也不影响） ----
if (-not $method) {
    try {
        $action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""
        $trigger = New-ScheduledTaskTrigger -AtLogOn
        $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
        Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
            -Description "OpenCode Go API 中转站（OpenAI 兼容接口）" -Force -ErrorAction Stop | Out-Null
        Write-Host "  [OK] 已注册计划任务: $taskName" -ForegroundColor Green
        $method = "计划任务"
    } catch {
        Write-Host "  [x] 计划任务也失败了: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host "      请右键本文件 -> 以管理员身份运行。"
        exit 1
    }
}

# ---- 立即后台启动一次 ----
$port = 8787
$cfgPath = Join-Path $PSScriptRoot "config.json"
if (Test-Path $cfgPath) {
    try {
        $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cfg.port) { $port = [int]$cfg.port }
    } catch { }
}

if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "  [OK] 中转站已经在运行了（端口 $port）" -ForegroundColor Green
} else {
    Write-Host "  正在后台启动中转站..."
    Start-Process wscript.exe -ArgumentList "`"$vbs`""
    Start-Sleep -Seconds 4
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        Write-Host "  [OK] 启动成功，地址 http://127.0.0.1:$port/" -ForegroundColor Green
    } else {
        Write-Host "  [!] 没检测到端口 $port，请查看 logs\relay.log" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "  自启方式: $method"
Write-Host "  以后每次开机都会自动在后台运行，不会弹出黑色窗口。"
Write-Host "  要取消自启，双击 uninstall-autostart.cmd"
Write-Host ""
