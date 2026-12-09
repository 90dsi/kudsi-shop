# Deploy the built DEADCODE site to PythonAnywhere.
#
# Usage:
#   $env:PA_API_TOKEN = "<your PythonAnywhere API token>"
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-pythonanywhere.ps1
#
# The token is read from the environment and never written to disk. Get one at
# https://www.pythonanywhere.com/account/#api_token

param(
    [string]$Username = "90dsi",
    [string]$Domain = "90dsi.pythonanywhere.com",
    [string]$RemoteDir = "/home/90dsi/deadcode-root"
)

$ErrorActionPreference = "Stop"

$token = $env:PA_API_TOKEN
if (-not $token) {
    throw "Set PA_API_TOKEN to your PythonAnywhere API token before running this script."
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $projectRoot "dist"
$apiBase = "https://www.pythonanywhere.com/api/v0/user/$Username"

Push-Location $projectRoot
try {
    Write-Host "Building DEADCODE for /play/..."
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Build failed." }

    if (-not (Test-Path $dist)) { throw "No dist directory was produced." }

    $files = Get-ChildItem $dist -Recurse -File
    $prefix = $dist.TrimEnd("\") + "\"
    foreach ($file in $files) {
        $relative = $file.FullName.Substring($prefix.Length).Replace("\", "/")
        $url = "$apiBase/files/path$RemoteDir/$relative"
        $code = curl.exe -s -o NUL -w "%{http_code}" `
            -H "Authorization: Token $token" `
            -F "content=@$($file.FullName)" `
            --max-time 120 $url
        if ($code -notin @("200", "201")) {
            throw "Upload failed for $relative (HTTP $code)."
        }
        Write-Host "uploaded $relative"
    }

    $reload = curl.exe -s -o NUL -w "%{http_code}" `
        -H "Authorization: Token $token" `
        -X POST --max-time 120 `
        "$apiBase/webapps/$Domain/reload/"
    if ($reload -ne "200") { throw "Reload failed (HTTP $reload)." }

    Write-Host ""
    Write-Host "Live: https://$Domain/play/"
}
finally {
    Pop-Location
}
