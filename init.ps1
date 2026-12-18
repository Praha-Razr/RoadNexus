$ErrorActionPreference='Stop'
function New-RoadSecret { [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }
if (!(Test-Path .env)) {
 (Get-Content .env.example).Replace('JWT_SECRET=',"JWT_SECRET=$(New-RoadSecret)").Replace('POSTGRES_PASSWORD=',"POSTGRES_PASSWORD=$(New-RoadSecret)").Replace('DEMO_PASSWORD=',"DEMO_PASSWORD=$([guid]::NewGuid().ToString('N').Substring(0,16))") | Set-Content .env
}
if (!(Test-Path .venv)) { py -m venv .venv }
.venv/Scripts/python -m pip install -r api/requirements.txt
Push-Location api
try {
 ../.venv/Scripts/python -m alembic upgrade head
 ../.venv/Scripts/python seed.py
} finally {Pop-Location}
Push-Location client
try {npm.cmd ci} finally {Pop-Location}
