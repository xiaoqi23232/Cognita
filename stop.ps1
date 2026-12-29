# 停止正在运行的中转站与后台守护进程（释放文件夹占用）
$ErrorActionPreference = "SilentlyContinue"
Set-Location -LiteralPath $PSScriptRoot

# 写入停止标记，防止守护进程自动拉起
$dataDir = Join-Path $PSScriptRoot "data"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
Set-Content -Path (Join-Path $dataDir ".stopped") -Value (Get-Date -Format "o") -Encoding UTF8

# 结束当前目录对应的 run.ps1 后台守护进程
$rootNorm = $PSScriptRoot.TrimEnd('\').ToLowerInvariant()
Get-CimInstance Win32_Process | Where-Object {
    ($_.Name -match '^(powershell|pwsh)\.exe$') -and
    $_.ProcessId -ne $PID -and
    $_.CommandLine -and
    $_.CommandLine.ToLowerInvariant().Contains($rootNorm) -and
    $_.CommandLine.ToLowerInvariant().Contains('run.ps1')
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    Write-Host "  已停止守护进程 PID $($_.ProcessId)"
}

$port = 8787
$cfgPath = Join-Path $PSScriptRoot "config.json"
if (Test-Path $cfgPath) {
    try {
        $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cfg.port) { $port = [int]$cfg.port }
    } catch { }
}

$conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if (-not $conns) {
    Write-Host "  中转站没有在运行（端口 $port 空闲）。"
    exit 0
}

$pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($p in $pids) {
    Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
    Write-Host "  已停止中转站进程 PID $p"
}

Start-Sleep -Milliseconds 500
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "  [!] 端口 $port 仍被占用，可能有其它程序。"
} else {
    Write-Host "  [OK] 中转站已停止。"
}
