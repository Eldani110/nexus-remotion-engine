# ==============================================================================
# Nexus Remotion Engine — Instalador Automático en 1 Comando (Windows PowerShell)
#
# Uso en PowerShell:
#   irm https://raw.githubusercontent.com/Eldani110/nexus-remotion-engine/main/scripts/install.ps1 | iex
# ==============================================================================
$ErrorActionPreference = "Stop"

$RepoUrl = if ($env:NEXUS_REMOTION_REPO) { $env:NEXUS_REMOTION_REPO } else { "https://github.com/Eldani110/nexus-remotion-engine.git" }
$InstallDir = if ($env:NEXUS_REMOTION_DIR) { $env:NEXUS_REMOTION_DIR } else { Join-Path $env:USERPROFILE "nexus-remotion" }
$ApiPort = if ($env:NEXUS_REMOTION_PORT) { $env:NEXUS_REMOTION_PORT } else { "3030" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Nexus Remotion Engine — Instalador Automático (Windows)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verificar git, node y npm
foreach ($bin in @("git", "node", "npm")) {
  if (-not (Get-Command $bin -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: Falta '$bin' en el sistema." -ForegroundColor Red
    Write-Host "Instala Node.js 20+ y Git:" -ForegroundColor Yellow
    Write-Host "  winget install OpenJS.NodeJS.LTS Git.Git Gyan.FFmpeg" -ForegroundColor Yellow
    exit 1
  }
}

$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 20) {
  Write-Host "ERROR: Se requiere Node.js >= 20 (tienes $(node -v))." -ForegroundColor Red
  exit 1
}
Write-Host "OK: Node.js $(node -v) y npm $(npm -v) detectados." -ForegroundColor Green

if (-not (Get-Command "ffmpeg" -ErrorAction SilentlyContinue)) {
  Write-Host "AVISO: ffmpeg no detectado. Puedes instalarlo con: winget install Gyan.FFmpeg" -ForegroundColor Yellow
} else {
  Write-Host "OK: ffmpeg detectado." -ForegroundColor Green
}

# 2. Clonar o actualizar repositorio
if (Test-Path (Join-Path $InstallDir ".git")) {
  Write-Host "Actualizando repositorio existente en $InstallDir..." -ForegroundColor Cyan
  Set-Location $InstallDir
  git fetch origin main --quiet
  git pull --ff-only origin main
} else {
  Write-Host "Clonando Nexus Remotion Engine en $InstallDir..." -ForegroundColor Cyan
  git clone --branch main $RepoUrl $InstallDir
  Set-Location $InstallDir
}

# 3. Instalar dependencias reproducibles
Write-Host "Instalando dependencias (npm ci)..." -ForegroundColor Cyan
$env:npm_config_onnxruntime_node_install_cuda = "skip"
npm ci --no-audit --no-fund

# 4. Asegurar Chromium para Remotion
Write-Host "Verificando Chromium para Remotion..." -ForegroundColor Cyan
npx remotion browser ensure

# 5. Bootstrap local (.env, carpetas y src/custom)
Write-Host "Configurando entorno local..." -ForegroundColor Cyan
node scripts/setup.mjs --quiet

# 6. Registrar tarea programada en inicio de sesión de Windows y arrancarla
if ($env:SKIP_SERVICE -ne "1") {
  $TaskName = "NexusRemotionAPI"
  $StartBat = Join-Path $InstallDir "start-remotion-api.cmd"
  @"
@echo off
cd /d "$InstallDir"
npm run api >> "%TEMP%\remotion-api.log" 2>&1
"@ | Set-Content -Path $StartBat -Encoding ASCII

  $Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$StartBat`"" -WorkingDirectory $InstallDir
  $Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 0) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

  Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "Nexus Remotion Render & Graphic Design API Server" -Force | Out-Null
  Start-ScheduledTask -TaskName $TaskName
  Write-Host "OK: Tarea de Windows '$TaskName' registrada e iniciada." -ForegroundColor Green

  # Crear lanzador y acceso directo en Menú Inicio para Remotion Studio (:3000)
  $StudioBat = Join-Path $InstallDir "start-remotion-studio.cmd"
  @"
@echo off
cd /d "$InstallDir"
schtasks /Run /TN "$TaskName" >nul 2>&1
start "" /B cmd /c "npx remotion studio --port 3000 >> ""%TEMP%\remotion-studio.log"" 2>&1"
timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"
"@ | Set-Content -Path $StudioBat -Encoding ASCII

  try {
    $StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
    $ShortcutPath = Join-Path $StartMenuDir "Remotion Studio.lnk"
    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
    $Shortcut.TargetPath = $StudioBat
    $Shortcut.WorkingDirectory = $InstallDir
    $Shortcut.Description = "Inicia Remotion API y abre Remotion Studio (:3000)"
    $Shortcut.Save()
    Write-Host "OK: Acceso directo 'Remotion Studio' creado en el Menú Inicio." -ForegroundColor Green
  } catch {
    Write-Host "AVISO: Puedes abrir Remotion Studio ejecutando $StudioBat" -ForegroundColor Yellow
  }

  Write-Host "Esperando a http://localhost:$ApiPort/health ..." -ForegroundColor Cyan
  for ($i = 0; $i -lt 25; $i++) {
    try {
      $resp = Invoke-RestMethod -Uri "http://localhost:$ApiPort/health" -TimeoutSec 2
      if ($resp.status -eq "ok") {
        Write-Host "OK: Remotion API responde correctamente." -ForegroundColor Green
        break
      }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
}

$EnvFile = Join-Path $InstallDir ".env"
$ApiKeyLine = (Get-Content $EnvFile | Where-Object { $_ -match "^REMOTION_API_KEY=" } | Select-Object -First 1)
$ApiKeyValue = if ($ApiKeyLine) { $ApiKeyLine.Substring("REMOTION_API_KEY=".Length).Trim() } else { "" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  Nexus Remotion Engine listo en este PC" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  Carpeta     : $InstallDir"
Write-Host "  URL Local   : http://localhost:$ApiPort"
Write-Host "  API Key     : $ApiKeyValue"
Write-Host ""
Write-Host "  Conéctalo en Nexus Agents -> Integraciones -> Remotion:"
Write-Host "     URL     : http://localhost:$ApiPort"
Write-Host "     API Key : $ApiKeyValue"
Write-Host ""
Write-Host "  Para actualizar este PC cuando subas nuevas herramientas:"
Write-Host "     cd `"$InstallDir`"; npm run update"
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""
