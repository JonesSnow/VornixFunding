param([switch]$Preview)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$portText = & node (Join-Path $PSScriptRoot 'start-windows.mjs') port
if ($LASTEXITCODE -ne 0 -or $portText -notmatch '^\d{1,5}$') { throw 'Could not read the configured VORNIX website port.' }
$port = [int]$portText
$baseUrl = "http://127.0.0.1:$port"

function Get-VornixProcesses {
  Get-CimInstance Win32_Process | Where-Object {
    $_.CommandLine -and ($_.Name -in 'node.exe', 'powershell.exe') -and
    ($_.CommandLine -match 'start-windows\.mjs|watch-status\.ps1')
  }
}

function Test-WebsiteReady {
  $client = [System.Net.Http.HttpClient]::new()
  $client.Timeout = [TimeSpan]::FromSeconds(15)
  try {
    $response = $client.GetAsync("$baseUrl/api/monitoring").GetAwaiter().GetResult()
    $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
    return $body.database -eq 'connected'
  } catch { return $false }
  finally { $client.Dispose() }
}

function Start-VornixWindow([string]$filename, [string]$label) {
  $script = Join-Path $projectRoot $filename
  if (-not (Test-Path -LiteralPath $script -PathType Leaf)) { throw "$label startup file is missing." }
  $process = Start-Process -FilePath $env:ComSpec -ArgumentList @('/d', '/k', "`"$script`"") -WorkingDirectory $projectRoot -WindowStyle Normal -PassThru
  Write-Output "$label window opened (PID $($process.Id))."
}

$processes = @(Get-VornixProcesses)
$website = @($processes | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine.Contains($projectRoot) -and $_.CommandLine -match 'start-windows\.mjs"?\s+website' }).Count -gt 0
$monitor = @($processes | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine.Contains($projectRoot) -and $_.CommandLine -match 'start-windows\.mjs"?\s+monitor' }).Count -gt 0
$telegram = @($processes | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine.Contains($projectRoot) -and $_.CommandLine -match 'start-windows\.mjs"?\s+telegram\s*$' }).Count -gt 0
$legacy = @($processes | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'start-windows\.mjs\s*$' }).Count -gt 0
$status = @($processes | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine.Contains($projectRoot) -and $_.CommandLine -match 'watch-status\.ps1' }).Count -gt 0

if ($Preview) {
  [pscustomobject]@{ WebsitePort = $port; ExistingWebsiteWindow = $website; ExistingMonitorWindow = $monitor; ExistingStatusWindow = $status; LegacyCombinedStack = $legacy; WebsiteReady = (Test-WebsiteReady) } | Format-List
  return
}
if ($legacy) { throw 'The older combined VORNIX window is running. Close that window before starting the separate log windows.' }

if (-not $website) {
  $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalAddress -in '127.0.0.1', '0.0.0.0', '::' } | Select-Object -First 1
  if ($listener) { throw "Port $port is already used by process $($listener.OwningProcess). Close that website window first." }
  Start-VornixWindow 'Website-VORNIX.cmd' 'Website and backend'
} else { Write-Output 'Website and backend window is already running.' }

$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline -and -not (Test-WebsiteReady)) { Start-Sleep -Seconds 3 }
if (-not (Test-WebsiteReady)) { throw "Website or database was not ready within three minutes. Read the website log window at $baseUrl." }

if (-not $monitor) { Start-VornixWindow 'Monitor-VORNIX.cmd' 'MT5 monitor' }
else { Write-Output 'MT5 monitor window is already running.' }
if (-not $telegram) {
  $telegramConfigured = & node (Join-Path $PSScriptRoot 'start-windows.mjs') telegram-configured
  if ($LASTEXITCODE -eq 0 -and $telegramConfigured -eq '1') { Start-VornixWindow 'Telegram-VORNIX.cmd' 'Telegram community' }
} else { Write-Output 'Telegram community window is already running.' }
if (-not $status) { Start-VornixWindow 'Status-VORNIX.cmd' 'Live status' }
else { Write-Output 'Live status window is already running.' }

Write-Output "VORNIX windows are open. Website: $baseUrl"
Write-Output 'Keep the website and MT5 monitor windows open while running the firm on this PC.'
