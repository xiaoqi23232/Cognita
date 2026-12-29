# 后台常驻运行 OpenCode Go 中转站（崩溃自动重启）
# 日志：
#   logs\relay.log    中转站本身的运行日志（UTF-8，自动轮转）
#   logs\launcher.log 启动器的事件日志
# 由 hidden.vbs 以隐藏窗口方式调用，也可以手动运行

$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot

$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$relayLog = Join-Path $logDir "relay.log"
$launchLog = Join-Path $logDir "launcher.log"
$dataDir = Join-Path $PSScriptRoot "data"
$stopMarker = Join-Path $dataDir ".stopped"

function Write-LauncherLog($msg) {
    try {
        [System.IO.File]::AppendAllText($launchLog, "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg`r`n", [System.Text.Encoding]::UTF8)
    } catch { }
}

# 读端口（默认 8787，可被 config.json 覆盖）
$port = 8787
$cfgPath = Join-Path $PSScriptRoot "config.json"
if (Test-Path $cfgPath) {
    try {
        $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cfg.port) { $port = [int]$cfg.port }
    } catch { }
}

# 单实例检查：端口已被监听就不再启动
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    Write-LauncherLog "端口 $port 已在监听，中转站应该已经在运行，本次不重复启动。"
    exit 0
}

# 启动时清掉「已停止」标记（手动启动 = 重新启用）
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
Remove-Item $stopMarker -Force -ErrorAction SilentlyContinue

Write-LauncherLog "======== 启动器开始运行（端口 $port）========"

$env:RELAY_LOG = $relayLog
$env:RELAY_SUPERVISED = "1"
$fastFails = 0
$first = $true

while ($true) {
    $start = Get-Date
    if ($first) {
        Remove-Item Env:\RELAY_NO_BROWSER -ErrorAction SilentlyContinue
        $first = $false
    } else {
        $env:RELAY_NO_BROWSER = "1"
    }

    Write-LauncherLog "启动中转站进程..."
    & node (Join-Path $PSScriptRoot "server.mjs")
    $code = $LASTEXITCODE
    $secs = [int]((Get-Date) - $start).TotalSeconds
    Write-LauncherLog "中转站进程退出（退出码 $code，运行了 $secs 秒）"

    # 网页上点了「停止中转站」-> 原地待命，不退出。
    # 这样之后双击 start.cmd（它会删掉标记）就能自动恢复，不用重新拉起启动器。
    if (Test-Path $stopMarker) {
        Write-LauncherLog "已停止（网页上的停止指令）。原地待命中——双击 start.cmd 即可恢复。"
        $waited = 0
        while (Test-Path $stopMarker) {
            Start-Sleep -Seconds 3
            $waited += 3
            if ($waited % 60 -eq 0) { Write-LauncherLog "仍在待命（已等待 $([int]($waited/60)) 分钟）" }
        }
        Write-LauncherLog "检测到停止标记被清除，重新启动中转站。"
        $env:RELAY_NO_BROWSER = "1"
        $fastFails = 0
        continue
    }

    # 网页上点了「重启」-> 很快退出，属于正常行为，不计入快速失败
    if ($secs -lt 10 -and $code -eq 0) {
        Write-LauncherLog "中转站正常退出（重启或手动停止），2 秒后拉起。"
        Start-Sleep -Seconds 2
        continue
    }

    if ($secs -lt 10) { $fastFails++ } else { $fastFails = 0 }
    if ($fastFails -ge 3) {
        Write-LauncherLog "连续 3 次启动后立刻退出，停止自动重启。请查看 relay.log 里的错误。"
        break
    }
    Start-Sleep -Seconds 3
}
