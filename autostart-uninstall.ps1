# 取消开机自启（启动文件夹 + 计划任务 都清掉）
$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot

$taskName = "OpenCodeGoRelay"
$startupDir = [Environment]::GetFolderPath("Startup")
$startupLink = Join-Path $startupDir "OpenCodeGoRelay.vbs"

Write-Host ""
$done = $false

if (Test-Path $startupLink) {
    Remove-Item -LiteralPath $startupLink -Force -ErrorAction SilentlyContinue
    if (-not (Test-Path $startupLink)) {
        Write-Host "  [OK] 已从启动文件夹移除。" -ForegroundColor Green
        $done = $true
    }
}

if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "  [OK] 已删除计划任务。" -ForegroundColor Green
    $done = $true
}

if (-not $done) {
    Write-Host "  没有找到任何开机自启设置（可能本来就没装）。"
}

Write-Host ""
Write-Host "  注意：中转站进程如果还在运行，需要双击 stop.cmd 才能停掉。"
Write-Host ""
