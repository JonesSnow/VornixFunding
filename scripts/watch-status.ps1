param([int]$Port = 0)

$ErrorActionPreference = 'Stop'
if ($Port -eq 0) {
  $portText = & node (Join-Path $PSScriptRoot 'start-windows.mjs') port
  if ($LASTEXITCODE -ne 0 -or $portText -notmatch '^\d{1,5}$') { throw 'Could not read the configured VORNIX website port.' }
  $Port = [int]$portText
}
if ($Port -lt 1 -or $Port -gt 65535) { throw 'The status window port is invalid.' }

while ($true) {
  Clear-Host
  Write-Output 'VORNIX | LIVE OPERATIONS'
  Write-Output (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
  Write-Output 'Website / database / MT5 agent / stock / monitoring capacity / Telegram worker'
  Write-Output ('-' * 58)
  & (Join-Path $PSScriptRoot 'check-local.ps1') -Port $Port
  try {
    $telegramWorker = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
      Where-Object { $_.CommandLine -match 'scripts[/\\]telegram-referrals\.mjs' } |
      Select-Object -First 1
    if ($telegramWorker) {
      Write-Output 'Telegram community worker: running (live referral joins still require an end-to-end check)'
    } else {
      Write-Output 'Telegram community worker: not running'
    }
  } catch {
    Write-Output 'Telegram community worker: process status unavailable'
  }
  Write-Output ''
  Write-Output 'Refreshes every 30 seconds. Press Ctrl+C to close this status window.'
  Start-Sleep -Seconds 30
}
