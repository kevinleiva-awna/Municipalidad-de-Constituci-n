# =============================================================================
# Compila la SPA y la deja dentro del backend, lista para commitear.
#
#   powershell -ExecutionPolicy Bypass -File deploy/hostinger/publicar.ps1
#   git add -A; git commit -m "..."; git push
#
# Hostinger reconstruye solo al recibir el push en la rama conectada.
#
# POR QUÉ SE VERSIONA EL BUILD: el Root directory de la app en el panel es
# `deploy/preprod/backend`, y desde ahí Hostinger no alcanza `frontend/`. En vez
# de mover el Root a la raíz del repo y depender de que el build remoto sepa
# navegar entre carpetas hermanas —tres supuestos que la documentación de
# Hostinger no confirma—, se compila local y se versiona el resultado.
#
# El efecto secundario es bueno: lo que se prueba es exactamente lo que se
# publica, sin un entorno de build remoto que pueda compilar distinto.
# =============================================================================

$ErrorActionPreference = 'Stop'

$repo   = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$front  = Join-Path $repo 'frontend'
$dist   = Join-Path $front 'dist'
$public = Join-Path $repo 'deploy\preprod\backend\public'

Write-Host "Compilando la SPA (modo hostinger)..."
Push-Location $front
try {
  & npm run build -- --mode hostinger 2>&1 | Select-Object -Last 6
  if ($LASTEXITCODE -ne 0) { throw "el build fallo con codigo $LASTEXITCODE" }
} finally { Pop-Location }

if (-not (Test-Path (Join-Path $dist 'index.html'))) {
  throw "El build no genero $dist\index.html"
}

# ⚠️  Se borra el contenido anterior en vez de sobreescribir. Vite hashea los
#     nombres de los assets, así que sin limpiar se acumularían los de todas las
#     versiones anteriores y el repo crecería sin control.
#
#     Guarda: solo se borra si la carpeta está vacía o si tiene pinta de build
#     (un index.html). Evita destruir algo puesto ahí a mano por error.
if (Test-Path $public) {
  $tieneIndex = Test-Path (Join-Path $public 'index.html')
  $vacia = -not (Get-ChildItem $public -Force | Select-Object -First 1)
  if (-not $tieneIndex -and -not $vacia) {
    throw "$public tiene contenido que no parece un build (sin index.html). Revisar a mano antes de continuar."
  }
  Remove-Item (Join-Path $public '*') -Recurse -Force
} else {
  New-Item -ItemType Directory -Path $public -Force | Out-Null
}

Copy-Item (Join-Path $dist '*') $public -Recurse -Force

# El .htaccess no sirve acá: en Hostinger la SPA la sirve Express desde public/,
# no Apache. Viene del bundle de cPanel y solo confundiría.
Remove-Item (Join-Path $public '.htaccess') -ErrorAction SilentlyContinue

$n = (Get-ChildItem $public -Recurse -File).Count
$kb = [math]::Round(((Get-ChildItem $public -Recurse -File | Measure-Object Length -Sum).Sum / 1KB))
Write-Host ""
Write-Host "OK  SPA publicada en deploy/preprod/backend/public"
Write-Host "    $n archivos, $kb KB"
Write-Host ""
Write-Host "Siguiente: git add -A; git commit; git push"
Write-Host "Hostinger reconstruye solo al recibir el push."
