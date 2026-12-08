$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$backupDirectory = Join-Path $projectRoot '.local-vornix\backups'
$logPath = Join-Path $backupDirectory 'neon-backup-status.log'

try {
  Set-Location -LiteralPath $projectRoot
  $output = & node (Join-Path $PSScriptRoot 'backup-neon-dump.mjs') 2>&1
  $code = $LASTEXITCODE
  $summary = if ($code -eq 0) { 'SUCCESS' } else { "FAILED (exit $code)" }
  Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) $summary"
  foreach ($line in $output) { Add-Content -LiteralPath $logPath -Value ([string]$line) }
  exit $code
} catch {
  Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) FAILED (scheduler could not run backup)"
  exit 1
}
