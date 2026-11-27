$ErrorActionPreference = "Stop"

function Invoke-Check([string]$Label, [scriptblock]$Command) {
    Write-Host "`n== $Label ==" -ForegroundColor Cyan
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE. Stop before creating a release."
    }
}

$nodeVersion = (node --version).TrimStart('v')
$parts = $nodeVersion.Split('.')
if ([int]$parts[0] -lt 22 -or ([int]$parts[0] -eq 22 -and [int]$parts[1] -lt 12)) {
    throw "Node.js 22.12 or later is required. Current version: $nodeVersion"
}

if (-not (Test-Path ".env.local")) {
    Write-Warning ".env.local is not present. Build checks may pass, but the app will require Supabase browser settings at runtime. Copy .env.example and configure the public Supabase URL/key locally."
}

Invoke-Check "Install exact lockfile dependencies" { npm.cmd ci }
Invoke-Check "Oxlint" { npm.cmd run lint }
Invoke-Check "Node preflight tests" { npm.cmd test }
Invoke-Check "Production build" { npm.cmd run build }

Write-Host "`nPreflight checks passed. This script does not deploy, create a GitHub repository, or configure production secrets." -ForegroundColor Green
