# =============================================================================
# Arma el ZIP de despliegue para Hostinger (somoscultura.app).
#
#   powershell -ExecutionPolicy Bypass -File deploy/hostinger/empaquetar.ps1
#
# Antes de correrlo, compilar el frontend:
#   cd frontend; npm run build -- --mode hostinger
#
# Resultado: deploy/hostinger/cultura-somoscultura.zip
# Se sube en el panel: Deployments -> Settings and redeploy -> Upload new files.
# =============================================================================

$ErrorActionPreference = 'Stop'

$repo  = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$src   = Join-Path $repo 'deploy\preprod\backend'
$out   = Join-Path $PSScriptRoot 'cultura-somoscultura.zip'
$stage = Join-Path $env:TEMP ('cultura-pkg-' + [guid]::NewGuid().ToString('N').Substring(0,8))

# La carpeta interna se llama `cultura-preprod/backend` a propósito: es la ruta
# que el panel tiene guardada en "Root directory". Si se renombra, hay que
# actualizarla también en el panel o el despliegue no encuentra la aplicación.
$pkg = Join-Path $stage 'cultura-preprod\backend'

# La SPA se toma de public/, que está versionada, y NO de frontend/dist: así el
# ZIP contiene exactamente lo mismo que el repositorio y lo que Hostinger
# reconstruye desde GitHub. Si están desincronizados, correr publicar.ps1.
if (-not (Test-Path (Join-Path $src 'public\index.html'))) {
  throw "No existe $src\public\index.html. Correr primero: deploy/hostinger/publicar.ps1"
}

New-Item -ItemType Directory -Path $pkg -Force | Out-Null

# Backend: solo el código. node_modules lo instala Hostinger; el .env real vive
# en las variables de entorno del panel y nunca viaja en el ZIP.
Copy-Item (Join-Path $src 'app.js')               $pkg
Copy-Item (Join-Path $src 'package.json')         $pkg
Copy-Item (Join-Path $src '.env.preprod.example') $pkg
Copy-Item (Join-Path $src 'src')    $pkg -Recurse
Copy-Item (Join-Path $src 'prisma') $pkg -Recurse

New-Item -ItemType Directory -Path (Join-Path $pkg 'uploads') -Force | Out-Null
New-Item -ItemType File -Path (Join-Path $pkg 'uploads\.gitkeep') -Force | Out-Null

# El build de la SPA va en public/: src/app.js lo detecta y lo sirve.
Copy-Item (Join-Path $src 'public') $pkg -Recurse

# ⚠️  NO usar Compress-Archive. En PowerShell 5.1 escribe los nombres de entrada
#     con backslash, y al descomprimir en Linux no crea carpetas: deja archivos
#     llamados "cultura-preprod\backend\app.js" y el despliegue falla.
#     Verificado. Por eso se arma entrada por entrada normalizando el separador.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (Test-Path $out) { Remove-Item $out -Force }
$zip = [System.IO.Compression.ZipFile]::Open($out, 'Create')
$n = 0
try {
  Get-ChildItem -Path $stage -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal)
    $n++
  }
} finally {
  $zip.Dispose()
}

Remove-Item $stage -Recurse -Force

# Comprobación: ninguna entrada puede llevar backslash ni traer node_modules.
$check = [System.IO.Compression.ZipFile]::OpenRead($out)
$bad   = $check.Entries | Where-Object { $_.FullName -match '\\|node_modules|package-lock|/\.env$' }
$total = $check.Entries.Count
$check.Dispose()
if ($bad) { throw "ZIP invalido: $($bad.Count) entradas con separador o contenido incorrecto" }

Write-Host "OK  $out"
Write-Host "    $total entradas, $('{0:N0}' -f ((Get-Item $out).Length/1KB)) KB"
