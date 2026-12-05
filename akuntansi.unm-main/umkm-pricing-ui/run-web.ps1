# PowerShell script to launch RCRAFT UMKM ABC Backend & UI
Set-Location $PSScriptRoot

$port = if ($env:PORT) { $env:PORT } else { "8080" }
Write-Host "Menjalankan RCRAFT Backend (SQLite + REST API) & UI di http://127.0.0.1:$port"
node backend/server.mjs
