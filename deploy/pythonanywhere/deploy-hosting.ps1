# Deploy the /host panel to PythonAnywhere via the API.
#
#   $env:PA_API_TOKEN = "<token from https://www.pythonanywhere.com/account/#api_token>"
#   powershell -ExecutionPolicy Bypass -File deploy\pythonanywhere\deploy-hosting.ps1
#
# Optional:
#   -RepoDir "/home/90dsi/kudsi-shop"   folder that is a git checkout of this repo
#   -Username "90dsi" -Domain "90dsi.pythonanywhere.com"
#   -NoReload                            pull only, do not press Reload

[CmdletBinding()]
param(
    [string]$Token = $env:PA_API_TOKEN,
    [string]$Username = "90dsi",
    [string]$Domain = "90dsi.pythonanywhere.com",
    [string]$RepoDir = "/home/90dsi/kudsi-shop",
    [switch]$NoReload
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

if (-not $Token) {
    throw "Set PA_API_TOKEN first: https://www.pythonanywhere.com/account/#api_token"
}

$api = "https://www.pythonanywhere.com/api/v0/user/$Username"
$headers = @{ Authorization = "Token $Token" }

function Invoke-Pa {
    param(
        [string]$Method,
        [string]$Path,
        $Body
    )
    $req = @{
        Method      = $Method
        Uri         = "$api$Path"
        Headers     = $headers
        ContentType = "application/json"
    }
    if ($null -ne $Body) { $req.Body = ($Body | ConvertTo-Json -Compress) }
    try {
        return Invoke-RestMethod @req
    } catch {
        $detail = ""
        if ($_.Exception.Response) {
            try {
                $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
                $detail = $reader.ReadToEnd()
            } catch { }
        }
        throw "PythonAnywhere API $Method $Path failed: $($_.Exception.Message) $detail"
    }
}

Write-Host "==> checking token" -ForegroundColor Cyan
$me = Invoke-Pa -Method GET -Path "/"
Write-Host "    account: $($me.username)"

Write-Host "==> opening a Bash console" -ForegroundColor Cyan
$console = Invoke-Pa -Method POST -Path "/consoles/" -Body @{
    executable        = "bash"
    working_directory = "/home/$Username"
}
$consoleId = $console.id
if (-not $consoleId) { throw "Could not create a console (no id returned)." }
Start-Sleep -Seconds 2

$command = @"
set -e
cd '$RepoDir'
echo "== git pull =="
git pull --ff-only
echo "__PULL_DONE__"
"@ -replace "`r`n", "`n"

Write-Host "==> pulling $RepoDir" -ForegroundColor Cyan
Invoke-Pa -Method POST -Path "/consoles/$consoleId/send_input/" -Body @{ input = "$command`n" } | Out-Null

$output = ""
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $state = Invoke-Pa -Method GET -Path "/consoles/$consoleId/"
    $output = [string]$state.output
    if ($output -match "__PULL_DONE__") { break }
    if ($output -match "fatal:|error:|CONFLICT|Aborting") { break }
}

Write-Host "--- console output ---"
Write-Host $output.Trim()
Write-Host "----------------------"

if ($output -notmatch "__PULL_DONE__") {
    throw "git pull did not finish. Read the console output above; the repo may need 'git status' / 'git stash' on the server."
}

if ($NoReload) {
    Write-Host "==> pull done; skipping reload (-NoReload)" -ForegroundColor Yellow
    return
}

Write-Host "==> reloading $Domain" -ForegroundColor Cyan
Invoke-Pa -Method POST -Path "/webapps/$Domain/reload/" -Body @{} | Out-Null

Start-Sleep -Seconds 5
Write-Host "==> verifying" -ForegroundColor Cyan
$root = Invoke-WebRequest -UseBasicParsing "https://$Domain/" -TimeoutSec 30
$hostPage = Invoke-WebRequest -UseBasicParsing "https://$Domain/host/" -TimeoutSec 30
$hasCard = $root.Content -match "card--host"
$hasPanel = $hostPage.Content -match "Kudasai Hostings"

Write-Host "    /        -> $($root.StatusCode), hosting card: $hasCard"
Write-Host "    /host/   -> $($hostPage.StatusCode), panel: $hasPanel"

if (-not ($hasCard -and $hasPanel)) {
    throw "Deploy finished but verification failed. Check the Web tab error log."
}
Write-Host "Done. https://$Domain/host/ is live." -ForegroundColor Green
