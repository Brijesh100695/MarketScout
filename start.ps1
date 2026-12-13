$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Test-PortInUse([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue)
}

if (-not (Test-Path (Join-Path $root ".venv\Scripts\python.exe"))) {
    throw "Missing .venv. Run .\setup.ps1 first."
}

if (-not (Test-PortInUse 8000)) {
    Start-Process -FilePath (Join-Path $root ".venv\Scripts\python.exe") `
        -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000") `
        -WorkingDirectory (Join-Path $root "backend") -WindowStyle Hidden
    Write-Host "Started backend at http://127.0.0.1:8000"
} else {
    Write-Host "Backend already uses port 8000."
}

if (-not (Test-PortInUse 5173)) {
    Start-Process -FilePath "npm.cmd" -ArgumentList @("run", "dev", "--", "--host", "127.0.0.1") `
        -WorkingDirectory (Join-Path $root "frontend") -WindowStyle Hidden
    Write-Host "Started frontend at http://localhost:5173"
} else {
    Write-Host "Frontend already uses port 5173."
}
