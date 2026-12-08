$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$desktop = [Environment]::GetFolderPath('Desktop')
if (-not $desktop -or -not (Test-Path -LiteralPath $desktop -PathType Container)) { throw 'Windows Desktop folder could not be found.' }
$folder = Join-Path $desktop 'VORNIX'
New-Item -ItemType Directory -Path $folder -Force | Out-Null

$shell = New-Object -ComObject WScript.Shell
$shortcuts = @(
  @{ Name = '01 Start Everything.lnk'; Target = 'Start-VORNIX.cmd'; Description = 'Open the website, MT5 monitor and live status in separate CMD windows.' },
  @{ Name = '02 Website Logs.lnk'; Target = 'Website-VORNIX.cmd'; Description = 'Start only the VORNIX website and backend CMD window.' },
  @{ Name = '03 MT5 Monitoring Logs.lnk'; Target = 'Monitor-VORNIX.cmd'; Description = 'Start only the local MT5 monitoring CMD window.' },
  @{ Name = '04 Live Status.lnk'; Target = 'Status-VORNIX.cmd'; Description = 'Open the read-only VORNIX operations status CMD window.' },
  @{ Name = '05 Close Everything.lnk'; Target = 'Close-VORNIX.cmd'; Description = 'Close only the VORNIX website, monitor, Telegram and status windows.' }
)
foreach ($item in $shortcuts) {
  $shortcutPath = Join-Path $folder $item.Name
  $targetPath = Join-Path $projectRoot $item.Target
  if (-not (Test-Path -LiteralPath $targetPath -PathType Leaf)) { throw "Startup file $($item.Target) is missing." }
  if (Test-Path -LiteralPath $shortcutPath) { Write-Output "Kept existing shortcut: $($item.Name)"; continue }
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = $targetPath
  $shortcut.WorkingDirectory = $projectRoot
  $shortcut.Description = $item.Description
  $shortcut.Save()
  Write-Output "Created desktop shortcut: $($item.Name)"
}
Write-Output "Desktop folder: $folder"
