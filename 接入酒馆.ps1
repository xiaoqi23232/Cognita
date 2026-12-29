# 一键把 SillyTavern（酒馆）的「自定义(OpenAI兼容)」端点指向本中转站
# 会自动备份原配置。酒馆正在运行时不会直接改（会被酒馆覆盖），会提示先关掉。

$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot

$port = 8787
$cfgPath = Join-Path $PSScriptRoot "config.json"
if (Test-Path $cfgPath) {
    try {
        $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cfg.port) { $port = [int]$cfg.port }
    } catch { }
}
$relayUrl = "http://127.0.0.1:$port/v1"
$defaultModel = "deepseek-v4.1-flash-nothink"

Write-Host ""
Write-Host "  ============================================"
Write-Host "    把酒馆接入 OpenCode Go 中转站"
Write-Host "  ============================================"
Write-Host ""

# ---------- 1. 定位酒馆 ----------
Write-Host "  正在定位酒馆目录..."
$stDir = ""
$out = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "find-st.ps1")
if ($out) { $stDir = ([string]$out).Trim() }

if (-not $stDir -or -not (Test-Path $stDir)) {
    Write-Host "  [x] 没找到酒馆目录。" -ForegroundColor Red
    Write-Host "      请手动改：酒馆 -> API 连接 -> 聊天补全来源选「自定义（OpenAI 兼容）」"
    Write-Host "               端点填 $relayUrl"
    exit 1
}
Write-Host "  酒馆目录: $stDir" -ForegroundColor Green

$settingsPath = Join-Path $stDir "data\default-user\settings.json"
if (-not (Test-Path $settingsPath)) {
    Write-Host "  [x] 找不到 $settingsPath" -ForegroundColor Red
    exit 1
}

# ---------- 2. 检查酒馆是否在运行 ----------
$running = $false
foreach ($p in @(8000, 8001, 8080)) {
    if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { $running = $true; break }
}
if ($running) {
    Write-Host ""
    Write-Host "  [!] 酒馆正在运行，直接改配置文件会被酒馆覆盖掉。" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  两个办法，任选一个："
    Write-Host ""
    Write-Host "  【推荐】在酒馆界面里改（10 秒）：" -ForegroundColor Cyan
    Write-Host "     1. 点顶部的插头图标「API 连接」"
    Write-Host "     2. 聊天补全来源 选「自定义（OpenAI 兼容）」"
    Write-Host "     3. 自定义端点 填：$relayUrl"
    Write-Host "     4. 点「连接」，然后从下拉框里选模型"
    Write-Host ""
    Write-Host "  【或者】先关掉酒馆，再运行本脚本。"
    Write-Host ""
    exit 2
}

# ---------- 3. 备份并修改 ----------
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backup = "$settingsPath.bak-$stamp"
Copy-Item -LiteralPath $settingsPath -Destination $backup -Force
Write-Host "  已备份原配置 -> $backup" -ForegroundColor DarkGray

try {
    $raw = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8
    $settings = $raw | ConvertFrom-Json

    $old = $settings.oai_settings.custom_url
    $oldModel = $settings.oai_settings.custom_model

    if (-not $settings.oai_settings) { throw "settings.json 里没有 oai_settings" }

    $settings.oai_settings.chat_completion_source = "custom"
    $settings.oai_settings.custom_url = $relayUrl
    $settings.oai_settings.custom_model = $defaultModel

    # 保持原有的缩进风格（酒馆用的是 4 空格）
    $json = $settings | ConvertTo-Json -Depth 100
    [System.IO.File]::WriteAllText($settingsPath, $json, (New-Object System.Text.UTF8Encoding($false)))

    Write-Host ""
    Write-Host "  [OK] 已改好：" -ForegroundColor Green
    Write-Host "       端点: $old  ->  $relayUrl"
    Write-Host "       模型: $oldModel  ->  $defaultModel"
    Write-Host ""
    Write-Host "  现在启动酒馆，点「连接」就能用了。"
    Write-Host "  想换回原来的配置，把备份文件改名回 settings.json 即可。"
} catch {
    Copy-Item -LiteralPath $backup -Destination $settingsPath -Force
    Write-Host "  [x] 修改失败，已还原: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
Write-Host ""
