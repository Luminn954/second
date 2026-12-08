$ErrorActionPreference = "Stop"
$backendRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $backendRoot ".venv\Scripts\python.exe"

if (-not (Test-Path $python)) {
  Write-Host "Creating Python virtual environment..."
  python -m venv (Join-Path $backendRoot ".venv")
  & $python -m pip install --no-compile -r (Join-Path $backendRoot "requirements.txt")
}

Push-Location $backendRoot
try {
  Write-Host "Ensuring MySQL schema & dev seed..."
  & $python scripts\init_db.py
  Write-Host "Starting SECOND FastAPI server at http://127.0.0.1:8000 (Swagger: /docs)"
  & $python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
} finally {
  Pop-Location
}
