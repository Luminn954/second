$ErrorActionPreference = "Stop"
$backendRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $backendRoot ".venv\Scripts\python.exe"
Push-Location $backendRoot
try {
  & $python scripts\backup_db.py
} finally {
  Pop-Location
}
