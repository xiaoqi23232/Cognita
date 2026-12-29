# 自动定位酒馆安装目录（通过监听 8000 端口的进程往上找）
$ErrorActionPreference = "SilentlyContinue"
$out = ""

foreach ($port in @(8000, 8001, 8080)) {
    $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $c) { continue }
    $p = Get-CimInstance Win32_Process -Filter "ProcessId = $($c.OwningProcess)"
    $depth = 0
    while ($p -and $depth -lt 6) {
        $cl = [string]$p.CommandLine
        if ($cl -match '([A-Za-z]:\\[^"]*?SillyTavern[^"\\]*)') { $out = $matches[1]; break }
        $p = Get-CimInstance Win32_Process -Filter "ProcessId = $($p.ParentProcessId)"
        $depth++
    }
    if ($out) { break }
}

if (-not $out) {
    foreach ($root in @("F:\", "E:\", "D:\", "C:\Users")) {
        $found = Get-ChildItem $root -Recurse -Depth 3 -Directory -Filter "SillyTavern*" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $out = $found.FullName; break }
    }
}

Write-Output $out
