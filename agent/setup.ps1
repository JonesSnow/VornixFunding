$ErrorActionPreference = 'Stop'

$python = Get-Command py.exe -ErrorAction SilentlyContinue
if (-not $python) {
  throw 'Python Launcher for Windows (py.exe) is required to set up the local MT5 agent.'
}

$venvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython)) {
  & $python.Source -3 -m venv (Join-Path $PSScriptRoot '.venv')
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the isolated MT5 agent Python environment.' }
}

& $venvPython -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Could not install the pinned MetaTrader 5 Python package.' }

& $venvPython -c "import MetaTrader5 as mt5; print(mt5.__version__)"
if ($LASTEXITCODE -ne 0) { throw 'The MetaTrader 5 Python module could not be imported.' }
