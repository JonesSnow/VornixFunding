param([switch]$Apply)

$ErrorActionPreference = 'Stop'
$cleanupRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
# Only dated verification builds; active development, E2E, production, data and backup directories are excluded.
$candidates = @('.next-build-verification-20261121', '.next-build-verification-20261122', '.next-verify-public-20261122')
$freedBytes = 0L
foreach ($name in $candidates) {
  $candidate = Join-Path $cleanupRoot $name
  if (-not (Test-Path -LiteralPath $candidate -PathType Container)) { continue }
  $resolved = (Resolve-Path -LiteralPath $candidate).Path
  if (-not $resolved.StartsWith($cleanupRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or
      (Split-Path -Leaf $resolved) -ne $name) { throw 'Cleanup target escaped the project folder.' }
  $item = Get-Item -LiteralPath $resolved -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Cleanup refuses linked directories.' }
  $links = Get-ChildItem -LiteralPath $resolved -Directory -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }
  if ($links) { throw 'Cleanup refuses a build folder containing linked directories.' }
  $bytes = (Get-ChildItem -LiteralPath $resolved -File -Recurse -Force | Measure-Object -Property Length -Sum).Sum
  if ($Apply) { Remove-Item -LiteralPath $resolved -Recurse -Force; $freedBytes += $bytes }
  [pscustomobject]@{ Folder = $name; MiB = [Math]::Round($bytes / 1MB, 1); Action = $(if ($Apply) { 'Removed' } else { 'Preview only' }) }
}
if ($Apply) { Write-Output ('Freed {0:N1} MiB of dated build artifacts.' -f ($freedBytes / 1MB)) }
else { Write-Output 'No files changed. Pass -Apply to remove only the listed dated verification builds.' }
