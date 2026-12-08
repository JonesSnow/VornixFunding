param([switch]$Preview)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$windows = @(
  @{ File = 'Monitor-VORNIX.cmd'; Label = 'MT5 monitor' },
  @{ File = 'Telegram-VORNIX.cmd'; Label = 'Telegram community' },
  @{ File = 'Website-VORNIX.cmd'; Label = 'Website and backend' },
  @{ File = 'Status-VORNIX.cmd'; Label = 'Live status' }
)

function Test-VornixWindow($process, [string]$file) {
  if ($process.Name -ne 'cmd.exe' -or -not $process.CommandLine) { return $false }
  $path = [regex]::Escape((Join-Path $projectRoot $file))
  return $process.CommandLine -match "(?i)\s/(?:c|k)\s+`"*$path`"*\s*$"
}

function Get-VornixWindows([string]$file) {
  @(Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" | Where-Object { Test-VornixWindow $_ $file })
}

$found = 0
foreach ($window in $windows) {
  foreach ($process in @(Get-VornixWindows $window.File)) {
    $found++
    if ($Preview) {
      Write-Output "$($window.Label): running (PID $($process.ProcessId))"
      continue
    }

    # Recheck the exact launcher before touching its process tree.
    $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ProcessId)" -ErrorAction SilentlyContinue
    if (-not $current -or -not (Test-VornixWindow $current $window.File)) { continue }
    Start-Process -FilePath taskkill.exe -ArgumentList @('/PID', [string]$process.ProcessId, '/T') -WindowStyle Hidden -Wait | Out-Null
    for ($attempt = 0; $attempt -lt 6; $attempt++) {
      if (-not @(Get-VornixWindows $window.File | Where-Object ProcessId -eq $process.ProcessId).Count) { break }
      Start-Sleep -Milliseconds 500
    }
    $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ProcessId)" -ErrorAction SilentlyContinue
    if ($current -and (Test-VornixWindow $current $window.File)) {
      $forced = Start-Process -FilePath taskkill.exe -ArgumentList @('/PID', [string]$process.ProcessId, '/T', '/F') -WindowStyle Hidden -Wait -PassThru
      if ($forced.ExitCode -ne 0) { throw "Could not close the $($window.Label) window." }
    }
    Write-Output "$($window.Label): closed."
  }
}

if ($found -eq 0) { Write-Output 'No VORNIX service windows are running.' }
elseif (-not $Preview) { Write-Output 'VORNIX service windows closed. The MT5 desktop terminal was left open.' }
