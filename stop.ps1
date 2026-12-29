# 停止正在运行的中转站
$ErrorActionPreference = "SilentlyContinue"
Set-Location -LiteralPath $PSScriptRoot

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
