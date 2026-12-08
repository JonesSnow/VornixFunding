param(
  [ValidateRange(1, 65535)]
  [int]$Port = 3002
)

$ErrorActionPreference = 'Stop'
$baseUrl = "http://127.0.0.1:$Port"

$healthJson = & curl.exe --silent --max-time 10 "$baseUrl/api/monitoring"
if ($LASTEXITCODE -ne 0) {
  Write-Output "VORNIX website: no response from $baseUrl"
  Write-Output "If the website is stopped, start it with: pnpm.cmd dev --port $Port"
  exit 1
}
try {
  $health = ($healthJson -join "`n") | ConvertFrom-Json -ErrorAction Stop
  if (-not $health.database) { throw 'Unexpected health response' }
} catch {
  Write-Output "VORNIX website: responding at $baseUrl, but monitoring health could not be checked."
  exit 1
}

Write-Output "VORNIX website: responding at $baseUrl"
Write-Output "Database: $($health.database)"
if ($health.database -ne 'connected') {
  Write-Output 'Database unavailable. Account reports and heartbeats cannot be verified. Check the website window for connection errors.'
  exit 1
}
if ($null -ne $health.staleAssignedAccounts) {
  Write-Output "Active accounts missing a fresh MT5 report: $($health.staleAssignedAccounts)"
}
if ($null -ne $health.capacity) {
  $capacity = $health.capacity
  Write-Output "MT5 rotation: $($capacity.queuedAccounts) queued; at least $($capacity.minimumRotationSeconds)s per account round; snapshot freshness $($capacity.snapshotFreshnessSeconds)s"
  if ($capacity.exceedsFreshnessWindow) {
    Write-Output 'Monitoring capacity warning: some assigned account reports will become stale before the next MT5 round.'
  }
}

$agent = $health.agent
if ($null -eq $agent) {
  Write-Output 'MT5 monitor: no heartbeat received yet'
  $agentReady = $false
} else {
  $age = if ($null -eq $agent.ageSeconds) { 'unknown' } else { "$($agent.ageSeconds) seconds" }
  Write-Output "MT5 monitor: $($agent.status) (last heartbeat: $age ago; errors: $($agent.errorCount))"
  Write-Output "Assigned accounts monitored: $($agent.accountsMonitored)"
  $agentReady = $agent.status -in 'HEALTHY','SYNCHRONIZING' -and $agent.errorCount -eq 0
}

try {
  $inventory = Invoke-RestMethod -Uri "$baseUrl/api/v1/inventory" -Method Get -TimeoutSec 10
  $inventoryReady = $true
  $stock = @($inventory.inventory)
  $available = ($stock | Measure-Object -Property available -Sum).Sum
  if ($null -eq $available) { $available = 0 }
  Write-Output "Verified demo accounts ready for sale: $available"
  foreach ($item in $stock) {
    Write-Output "  $($item.category) $($item.size): $($item.available)"
  }
} catch {
  Write-Output 'Demo inventory: could not be checked'
  $inventoryReady = $false
}

if (-not $agentReady -or $inventoryReady -eq $false -or $health.status -ne 'healthy') {
  if ($health.staleAssignedAccounts -gt 0) {
    Write-Output 'Check MT5 report submission errors in the monitor window. A heartbeat alone cannot confirm trader balances are current.'
  }
  if ($health.capacity.exceedsFreshnessWindow) {
    Write-Output 'Action needed: reduce the accounts assigned to this terminal or add independently monitored terminal capacity before promising 90-second freshness.'
  } else {
    Write-Output 'Action needed: check the website and MT5 monitor windows, then run this check again.'
  }
  exit 1
}

if ($health.agent.accountsMonitored -eq 0 -and $health.capacity.queuedAccounts -gt 0) {
  Write-Output 'Website, database and MT5 monitor are healthy. An assigned account is being checked; review its report after the current sweep.'
} elseif ($health.agent.accountsMonitored -eq 0) {
  Write-Output 'Website, database and MT5 monitor are healthy. Zero monitored accounts is normal while stock is unassigned.'
} else {
  Write-Output "Website, database and MT5 monitor are healthy. Active trader accounts monitored: $($health.agent.accountsMonitored)."
}
