$ErrorActionPreference = 'Stop'

$venvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython)) {
  throw 'Run agent/setup.ps1 once before starting the local MT5 monitor.'
}

& $venvPython (Join-Path $PSScriptRoot 'agent.py')
exit $LASTEXITCODE
