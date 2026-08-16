# =============================================================================
# Despliegue por SSH a somoscultura.app, sin pasar por el panel.
#
#   cd frontend; npm run build -- --mode hostinger
#   powershell -ExecutionPolicy Bypass -File deploy/hostinger/desplegar.ps1
#
# Copia el código sobre la versión activa y reinicia el proceso llamando al
# endpoint de mantenimiento. El reinicio es imprescindible: Node carga el código
# en memoria al arrancar y no relee el disco (medido: el proceso estuvo 20 horas
# sin reciclar por su cuenta).
#
# ⚠️  ESTO NO REEMPLAZA AL ZIP DEL PANEL. Cada "Save and redeploy" extrae el ZIP
#     en una carpeta de versión nueva y repunta `current`: todo lo desplegado por
#     acá se pierde en silencio y el sitio retrocede. Después de usar este script,
#     regenerar el ZIP con empaquetar.ps1 y guardarlo, para que el día que alguien
#     toque el panel no revierta el trabajo.
#
# Token: se lee de $env:CULTURA_RESTART_TOKEN o de deploy/hostinger/.restart-token
#        (ese archivo está en .gitignore y no se versiona).
# =============================================================================

$ErrorActionPreference = 'Stop'

$repo  = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$src   = Join-Path $repo 'deploy\preprod\backend'
$host_ = 'cultura'                     # alias de ~/.ssh/config
$remoto = '~/domains/somoscultura.app/hbuilds/current/nodejs'

# --- token ---
$token = $env:CULTURA_RESTART_TOKEN
if (-not $token) {
  $tf = Join-Path $PSScriptRoot '.restart-token'
  if (Test-Path $tf) { $token = (Get-Content $tf -Raw).Trim() }
}
if (-not $token) {
  throw "Falta el token. Definir `$env:CULTURA_RESTART_TOKEN o crear deploy/hostinger/.restart-token"
}

# La SPA sale de public/ versionada, no de frontend/dist, para desplegar
# exactamente lo que está en el repositorio. Si no coinciden, correr publicar.ps1.
if (-not (Test-Path (Join-Path $src 'public\index.html'))) {
  throw "No existe $src\public\index.html. Correr primero: deploy/hostinger/publicar.ps1"
}

# --- staging: mismo contenido que el ZIP, sin node_modules ni .env ---
$stage = Join-Path $env:TEMP ('cultura-dep-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Path $stage -Force | Out-Null
Copy-Item (Join-Path $src 'app.js')       $stage
Copy-Item (Join-Path $src 'package.json') $stage
Copy-Item (Join-Path $src 'src')          $stage -Recurse
Copy-Item (Join-Path $src 'prisma')       $stage -Recurse
Copy-Item (Join-Path $src 'public')       $stage -Recurse

# ⚠️  Empaquetar con `tar` a un ARCHIVO y después copiarlo. No canalizar el tar
#     por una tubería de PowerShell: PS 5.1 trata las tuberías como texto y
#     corrompe los bytes del comprimido.
$tgz = Join-Path $env:TEMP 'cultura-deploy.tgz'
if (Test-Path $tgz) { Remove-Item $tgz -Force }
& tar -czf $tgz -C $stage .
if ($LASTEXITCODE -ne 0) { throw "tar fallo con codigo $LASTEXITCODE" }

Write-Host "Subiendo $('{0:N0}' -f ((Get-Item $tgz).Length/1KB)) KB..."
& scp -q $tgz "${host_}:/tmp/cultura-deploy.tgz"
if ($LASTEXITCODE -ne 0) { throw "scp fallo con codigo $LASTEXITCODE" }

# Extraer encima de la versión activa. node_modules no se toca: no viaja en el
# tar, así que sobrevive. Si cambiaron las dependencias hay que correr npm
# install aparte — este script no lo hace y por eso avisa.
$cmd = "set -e; tar -xzf /tmp/cultura-deploy.tgz -C $remoto; rm -f /tmp/cultura-deploy.tgz; echo extraido"
& ssh $host_ $cmd
if ($LASTEXITCODE -ne 0) { throw "la extraccion remota fallo" }

Remove-Item $stage -Recurse -Force
Remove-Item $tgz -Force

# --- reinicio ---
Write-Host "Reiniciando el proceso..."
try {
  $r = Invoke-RestMethod -Method Post -TimeoutSec 20 `
        -Uri 'https://somoscultura.app/api/_mantenimiento/reiniciar' `
        -Headers @{ 'X-Restart-Token' = $token }
  Write-Host "  $($r.mensaje)"
} catch {
  throw "El endpoint de reinicio no respondio como se esperaba. Si devuelve 404, revisar que RESTART_TOKEN este cargado en el panel y coincida. Detalle: $($_.Exception.Message)"
}

# --- verificación: esperar a que vuelva ---
Write-Host "Esperando a que vuelva..."
$ok = $false
foreach ($i in 1..20) {
  Start-Sleep -Seconds 3
  try {
    $h = Invoke-RestMethod -Uri 'https://somoscultura.app/api/health' -TimeoutSec 10
    if ($h.ok) { $ok = $true; break }
  } catch { }
}
if (-not $ok) { throw "El sitio no volvio despues de 60s. Revisar Runtime logs en el panel." }

# Que /api/health responda solo prueba que el proceso vive; esta consulta prueba
# que ademas llega a la base.
$datos = Invoke-RestMethod -Uri 'https://somoscultura.app/api/eventos' -TimeoutSec 15
Write-Host ""
Write-Host "OK  desplegado y verificado"
Write-Host "    /api/health responde y /api/eventos devuelve $($datos.items.Count) eventos"
Write-Host ""
Write-Host "RECORDATORIO: regenerar el ZIP con empaquetar.ps1 y guardarlo, o el"
Write-Host "proximo 'Save and redeploy' del panel revierte este despliegue."
