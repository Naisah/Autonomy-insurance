# One-command demo reset (T111): starts Postgres and resets/seeds all workspaces.
# Safe to run again, also after a run that stopped part way: each database is dropped, migrated
# and seeded from the start.
$ErrorActionPreference = "Stop"

# $ErrorActionPreference does not stop on a failing program (docker, npm), so the script used to
# print "reset and seeded" after a failed reset. Each step now checks the exit code.
function Invoke-DemoStep([string]$label, [scriptblock]$step) {
  Write-Host "$label..."
  & $step
  if ($LASTEXITCODE -ne 0) {
    throw "$label failed (exit code $LASTEXITCODE). Fix the error above, then run this script again."
  }
}

# --wait: on a first start Postgres is still creating the databases when docker returns.
Invoke-DemoStep "Starting Postgres" { docker compose up -d --wait postgres }
Invoke-DemoStep "Resetting and seeding the databases" { npm run db:reset }
Write-Host "Demo databases reset and seeded."
