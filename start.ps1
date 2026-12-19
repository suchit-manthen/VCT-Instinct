# VCT Instinct — local launcher
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"

Write-Host "==> Preparing backend" -ForegroundColor Cyan
Push-Location $backend
python -m pip install -q -r requirements.txt
python manage.py migrate --noinput
python manage.py bootstrap_live_site
python manage.py ensure_admin
Pop-Location

if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    Write-Host "==> Installing frontend dependencies" -ForegroundColor Cyan
    Push-Location $frontend
    npm install --no-audit --no-fund
    Pop-Location
}

Write-Host "==> Starting servers" -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$backend'; python manage.py runserver 127.0.0.1:8000"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$frontend'; npm run dev"

Write-Host ""
Write-Host "Site        http://localhost:5173" -ForegroundColor Green
Write-Host "API         http://127.0.0.1:8000/api/" -ForegroundColor Green
Write-Host "Admin       http://127.0.0.1:8000/django-admin/" -ForegroundColor Green
Write-Host "Studio      http://localhost:5173/studio" -ForegroundColor Green
