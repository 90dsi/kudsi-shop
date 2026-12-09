# Deploy the /host panel to PythonAnywhere via the files API.
#
# PythonAnywhere free accounts cannot start API consoles or scheduled tasks,
# so this uploads the runtime files directly and reloads the web app.
#
#   $env:PA_API_TOKEN = "<token from https://www.pythonanywhere.com/account/#api_token>"
#   powershell -ExecutionPolicy Bypass -File deploy\pythonanywhere\deploy-hosting.ps1
#
# Optional:
#   -Username "90dsi" -Domain "90dsi.pythonanywhere.com"
#   -AppDir "/home/90dsi/kudsi-shop"    repo path on the server
#   -NoReload                            upload only
#   -DryRun                              validate + list files, upload nothing

[CmdletBinding()]
param(
    [string]$Token = $env:PA_API_TOKEN,
    [string]$Username = "90dsi",
    [string]$Domain = "90dsi.pythonanywhere.com",
    [string]$AppDir = "/home/90dsi/kudsi-shop",
    [switch]$NoReload,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

if (-not $Token) {
    throw "Set PA_API_TOKEN first: https://www.pythonanywhere.com/account/#api_token"
}

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$api = "https://www.pythonanywhere.com/api/v0/user/$Username"
$headers = @{ Authorization = "Token $Token" }

# Files that make up the hosting feature. Order does not matter.
$files = @(
    "app.py",
    "notify.py",
    "deploy/pythonanywhere/landing.html",
    "deploy/pythonanywhere/subpath.py",
    "hosting/__init__.py",
    "hosting/db.py",
    "hosting/scan.py",
    "hosting/views.py",
    "hosting/static/host.css",
    "hosting/templates/base.html",
    "hosting/templates/index.html",
    "hosting/templates/login.html",
    "hosting/templates/submit.html",
    "hosting/templates/dashboard.html",
    "hosting/templates/bot.html",
    "hosting/templates/file.html",
    "hosting/templates/admin.html",
    "hosting/templates/admin_bot.html",
    "hosting/templates/rules.html"
)

Write-Host "==> checking token" -ForegroundColor Cyan
try {
    $webapps = Invoke-RestMethod -Uri "$api/webapps/" -Headers $headers -TimeoutSec 30
} catch {
    throw "Token check failed: $($_.Exception.Message)"
}
$app = @($webapps) | Where-Object { $_.domain_name -eq $Domain } | Select-Object -First 1
if (-not $app) { throw "Token works, but no web app named $Domain was found." }
Write-Host "    $Username · $($app.domain_name) · source $($app.source_directory)"

$missing = @()
foreach ($rel in $files) {
    $src = Join-Path $root ($rel -replace '/', '\')
    if (-not (Test-Path $src)) { $missing += $rel; continue }
    if ($DryRun) { Write-Host "    would upload $rel" }
}
if ($missing.Count) { throw "Missing local file(s): $($missing -join ', ')" }
if ($DryRun) {
    Write-Host "Dry run OK. $($files.Count) files are ready to upload." -ForegroundColor Yellow
    return
}

Write-Host "==> uploading $($files.Count) files" -ForegroundColor Cyan
foreach ($rel in $files) {
    $src = Join-Path $root ($rel -replace '/', '\')
    $url = "$api/files/path$($AppDir.TrimEnd('/'))/$rel"
    $code = & curl.exe -s -o NUL -w "%{http_code}" -X POST -H "Authorization: Token $Token" -F "content=@$src" $url
    if ($code -notin @("200", "201")) { throw "Upload failed for $rel (HTTP $code)" }
    Write-Host "    $code $rel"
    Start-Sleep -Milliseconds 150
}

if ($NoReload) {
    Write-Host "==> upload done; skipping reload (-NoReload)" -ForegroundColor Yellow
    return
}

Write-Host "==> reloading $Domain" -ForegroundColor Cyan
Invoke-RestMethod -Method POST -Uri "$api/webapps/$Domain/reload/" -Headers $headers -ContentType "application/json" -Body "{}" -TimeoutSec 60 | Out-Null

Write-Host "==> verifying" -ForegroundColor Cyan
Start-Sleep -Seconds 4
$rootPage = Invoke-WebRequest -UseBasicParsing "https://$Domain/" -TimeoutSec 30
$hostPage = Invoke-WebRequest -UseBasicParsing "https://$Domain/host/" -TimeoutSec 30
$cssPage = Invoke-WebRequest -UseBasicParsing "https://$Domain/host/assets/host.css" -TimeoutSec 30
$hasCard = $rootPage.Content -match "card--host"
$hasPanel = $hostPage.Content -match "Kudasai Hostings"
$hasCss = $cssPage.Content -match "--accent"

Write-Host "    /                  -> $($rootPage.StatusCode), hosting card: $hasCard"
Write-Host "    /host/             -> $($hostPage.StatusCode), panel: $hasPanel"
Write-Host "    /host/assets/...   -> $($cssPage.StatusCode), css: $hasCss"

if (-not ($hasCard -and $hasPanel -and $hasCss)) {
    throw "Upload finished but verification failed. Check the Web tab error log."
}
Write-Host "Done. https://$Domain/host/ is live." -ForegroundColor Green
