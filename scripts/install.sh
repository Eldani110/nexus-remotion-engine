#!/usr/bin/env bash
# ==============================================================================
# Nexus Remotion Engine — Instalador Automático en 1 Comando (Ubuntu / macOS)
#
# Uso:
#   curl -fsSL https://raw.githubusercontent.com/Eldani110/nexus-remotion-engine/main/scripts/install.sh | bash
#
# Variables opcionales:
#   NEXUS_REMOTION_DIR   Carpeta de instalación (por defecto: $HOME/nexus-remotion)
#   NEXUS_REMOTION_PORT  Puerto de la API (por defecto: 3030)
#   SKIP_SERVICE=1       No registrar servicio en segundo plano
# ==============================================================================
set -euo pipefail

REPO_URL="${NEXUS_REMOTION_REPO:-https://github.com/Eldani110/nexus-remotion-engine.git}"
INSTALL_DIR="${NEXUS_REMOTION_DIR:-$HOME/nexus-remotion}"
API_PORT="${NEXUS_REMOTION_PORT:-3030}"
OS_NAME="$(uname -s)"

echo ""
echo "=========================================================="
echo "  Nexus Remotion Engine — Instalador Automático ($OS_NAME)"
echo "=========================================================="
echo ""

# 1. Verificar herramientas base
for bin in git node npm; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "❌ Falta '$bin' en el sistema."
    if [ "$OS_NAME" = "Linux" ]; then
      echo "   Instala Node.js 20+ y git antes de continuar:"
      echo "   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -"
      echo "   sudo apt install -y nodejs git ffmpeg"
    else
      echo "   Instala con Homebrew: brew install node@20 git ffmpeg"
    fi
    exit 1
  fi
done

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "❌ Se requiere Node.js >= 20 (tienes $(node -v)). Actualiza Node.js y reintenta."
  exit 1
fi
echo "✅ Node.js $(node -v) y npm $(npm -v) detectados."

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "⚠️  ffmpeg no está instalado."
  if [ "$OS_NAME" = "Linux" ] && command -v apt-get >/dev/null 2>&1; then
    echo "   Instalando ffmpeg con apt..."
    sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg || true
  elif [ "$OS_NAME" = "Darwin" ] && command -v brew >/dev/null 2>&1; then
    echo "   Instalando ffmpeg con Homebrew..."
    brew install ffmpeg || true
  else
    echo "   Instala ffmpeg manualmente para habilitar audio, Whisper y muxing rápido."
  fi
else
  echo "✅ ffmpeg detectado."
fi

# 2. Clonar o actualizar el repositorio base
if [ -d "$INSTALL_DIR/.git" ]; then
  echo "📦 Carpeta existente detectada en $INSTALL_DIR — actualizando motor base..."
  cd "$INSTALL_DIR"
  git fetch origin main --quiet
  git pull --ff-only origin main
else
  echo "📦 Clonando Nexus Remotion Engine en $INSTALL_DIR..."
  git clone --branch main "$REPO_URL" "$INSTALL_DIR"
  cd "$INSTALL_DIR"
fi

# 3. Instalar dependencias reproducibles (omitiendo CUDA en PCs sin GPU NVIDIA)
echo "📥 Instalando dependencias (npm ci)..."
npm_config_onnxruntime_node_install_cuda=skip npm ci --no-audit --no-fund

# 4. Asegurar navegador headless Chromium para Remotion
echo "🌐 Verificando Chromium para Remotion..."
npx remotion browser ensure || true

# 5. Bootstrap local (.env con API Key única, carpetas media/out/models, src/custom)
echo "⚙️  Configurando entorno local..."
node scripts/setup.mjs --quiet

if [ "$API_PORT" != "3030" ] && [ -f "$INSTALL_DIR/.env" ]; then
  sed -i.bak "s/^PORT=.*/PORT=$API_PORT/" "$INSTALL_DIR/.env" && rm -f "$INSTALL_DIR/.env.bak"
  sed -i.bak "s|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=http://localhost:$API_PORT|" "$INSTALL_DIR/.env" && rm -f "$INSTALL_DIR/.env.bak"
fi

chmod +x "$INSTALL_DIR/start-remotion.sh" "$INSTALL_DIR/scripts/install.sh" 2>/dev/null || true

# 6. Configurar servicio automático en segundo plano
if [ "${SKIP_SERVICE:-0}" != "1" ]; then
  NPM_BIN="$(command -v npm)"
  NODE_DIR="$(dirname "$(command -v node)")"

  if [ "$OS_NAME" = "Linux" ] && command -v systemctl >/dev/null 2>&1; then
    UNIT_DIR="$HOME/.config/systemd/user"
    UNIT_FILE="$UNIT_DIR/remotion-api.service"
    mkdir -p "$UNIT_DIR"
    cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Nexus Remotion Render & Graphic Design API Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$INSTALL_DIR
Environment=PATH=$NODE_DIR:/usr/local/bin:/usr/bin:/bin
ExecStart=$NPM_BIN run api
Restart=always
RestartSec=3
StandardOutput=append:/tmp/remotion-api.log
StandardError=append:/tmp/remotion-api.log

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload
    systemctl --user enable --now remotion-api.service
    systemctl --user restart remotion-api.service
    echo "✅ Servicio systemd --user 'remotion-api.service' instalado y activo."

    # Crear lanzador de escritorio / menú de aplicaciones para Remotion Studio (:3000)
    APP_DIR="$HOME/.local/share/applications"
    DESKTOP_FILE="$APP_DIR/remotion.desktop"
    mkdir -p "$APP_DIR"
    cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Remotion
GenericName=Remotion Video Studio & API
Comment=Inicia Remotion API (:$API_PORT) y abre Remotion Studio (:3000)
Exec=$INSTALL_DIR/start-remotion.sh start
Icon=$INSTALL_DIR/assets/remotion-icon.svg
Path=$INSTALL_DIR
Terminal=false
StartupNotify=true
Categories=AudioVideo;Video;Development;
Keywords=remotion;video;studio;render;nexus;
Actions=RestartApi;ViewLogs;StopStudio;

[Desktop Action RestartApi]
Name=Reiniciar Remotion API (:$API_PORT)
Exec=$INSTALL_DIR/start-remotion.sh restart-api

[Desktop Action ViewLogs]
Name=Ver logs de Remotion
Exec=$INSTALL_DIR/start-remotion.sh logs

[Desktop Action StopStudio]
Name=Detener Remotion Studio (:3000)
Exec=$INSTALL_DIR/start-remotion.sh stop-studio
EOF
    chmod +x "$DESKTOP_FILE"
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APP_DIR" 2>/dev/null || true
    echo "✅ Acceso directo de Remotion Studio creado en el menú de aplicaciones."

  elif [ "$OS_NAME" = "Darwin" ]; then
    PLIST_DIR="$HOME/Library/LaunchAgents"
    PLIST_FILE="$PLIST_DIR/com.nexus.remotion-api.plist"
    mkdir -p "$PLIST_DIR"
    cat > "$PLIST_FILE" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.nexus.remotion-api</string>
  <key>WorkingDirectory</key>
  <string>$INSTALL_DIR</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NPM_BIN</string>
    <string>run</string>
    <string>api</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/remotion-api.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/remotion-api.log</string>
</dict>
</plist>
EOF
    UID_NUM="$(id -u)"
    launchctl bootout "gui/$UID_NUM" "$PLIST_FILE" 2>/dev/null || true
    launchctl bootstrap "gui/$UID_NUM" "$PLIST_FILE"
    echo "✅ LaunchAgent macOS 'com.nexus.remotion-api' instalado y activo."

    # Crear lanzador clicable para abrir Remotion Studio en macOS
    MAC_LAUNCHER="$HOME/Applications/Remotion Studio.command"
    mkdir -p "$HOME/Applications"
    cat > "$MAC_LAUNCHER" <<EOF
#!/usr/bin/env bash
"$INSTALL_DIR/start-remotion.sh" start
EOF
    chmod +x "$MAC_LAUNCHER"
    echo "✅ Lanzador de Remotion Studio creado en $MAC_LAUNCHER"
  fi

  # Esperar a que la API responda
  echo "⏳ Esperando a que Remotion API responda en http://localhost:$API_PORT/health..."
  for _ in $(seq 1 25); do
    if curl -sf --max-time 2 "http://localhost:$API_PORT/health" >/dev/null 2>&1; then
      echo "✅ Remotion API responde correctamente."
      break
    fi
    sleep 1
  done
fi

API_KEY_VALUE="$(grep -E '^REMOTION_API_KEY=' "$INSTALL_DIR/.env" 2>/dev/null | cut -d'=' -f2- || true)"

echo ""
echo "=========================================================="
echo "  🚀 Nexus Remotion Engine listo en este PC"
echo "=========================================================="
echo "  Carpeta     : $INSTALL_DIR"
echo "  URL Local   : http://localhost:$API_PORT"
echo "  API Key     : $API_KEY_VALUE"
echo ""
echo "  👉 Conéctalo en Nexus Agents → Integraciones → Remotion:"
echo "     URL     : http://localhost:$API_PORT"
echo "     API Key : $API_KEY_VALUE"
echo ""
echo "  🔄 Para actualizar este PC cuando subas nuevas herramientas:"
echo "     cd \"$INSTALL_DIR\" && npm run update"
echo "=========================================================="
echo ""
