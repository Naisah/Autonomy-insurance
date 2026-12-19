# One-command demo reset (T111): starts Postgres and resets/seeds all workspaces.
$ErrorActionPreference = "Stop"
docker compose up -d postgres
npm run db:reset
Write-Host "Demo databases reset and seeded."
