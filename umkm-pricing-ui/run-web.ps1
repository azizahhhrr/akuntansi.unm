# PowerShell script to launch the UMKM Pricing UI in a web browser
# Navigate to the project directory
Set-Location "${env:USERPROFILE}\.gemini\antigravity\scratch\umkm-pricing-ui"

# Ensure required npm packages are installed (if a package.json exists)
if (Test-Path "package.json") {
    Write-Host "Installing npm dependencies..."
    npm install
}

# Launch a simple static web server on port 8080
# You can use the built‑in Python server or http‑server via npx
# Option 1: Python (available on most systems)
Write-Host "Starting Python HTTP server on http://localhost:8080"
python -m http.server 8080

# Option 2: If you prefer Node's http‑server (uncomment the next lines)
# Write-Host "Starting http‑server on http://localhost:8080"
# npx http-server . -p 8080
