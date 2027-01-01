$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$mcpScript = Join-Path $root "cognita-mcp.mjs"
$pluginDir = Join-Path $root ".agents\plugins\cognita-bridge"
$cfgPath = Join-Path $pluginDir "mcp_config.json"

Write-Host "=== Cognita AGY Takeover Setup ===" -ForegroundColor Cyan
Write-Host "Workspace: $root"

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host "[ERROR] Node.js 18+ not found in PATH. Please install Node.js first." -ForegroundColor Red
  exit 1
}
Write-Host "Node.js: $(node --version)" -ForegroundColor Green

if (-not (Test-Path $mcpScript)) {
  Write-Host "[ERROR] Missing cognita-mcp.mjs in $root" -ForegroundColor Red
  exit 1
}
if (-not (Test-Path $pluginDir)) {
  New-Item -ItemType Directory -Path $pluginDir -Force | Out-Null
}

$cfgObj = [ordered]@{
  mcpServers = [ordered]@{
    cognita = [ordered]@{
      command = "node"
      args = @($mcpScript)
      env = [ordered]@{
        COGNITA_RELAY_URL = "http://127.0.0.1:8787"
      }
    }
  }
}

$json = $cfgObj | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($cfgPath, $json + "`n", (New-Object System.Text.UTF8Encoding($false)))

Write-Host ""
Write-Host "[OK] Updated MCP config: $cfgPath" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. Start Cognita (double-click start.cmd or Cognita.exe) and open http://127.0.0.1:8787/"
Write-Host "  2. Go to Cognita -> Model Kernel -> switch to 'AGY Takeover' and enable it"
Write-Host "  3. Open this folder ($root) in Antigravity (AGY) and reload plugins if needed"
Write-Host "  4. Tell AGY: '进入 QQ 待机值班模式' to start 0-Token standby & auto-handoff"
