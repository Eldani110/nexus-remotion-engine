#!/usr/bin/env bash
set -euo pipefail

REMOTION_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ICON_PATH="$REMOTION_DIR/assets/remotion-icon.svg"
STUDIO_LOG="/tmp/remotion-studio.log"
API_LOG="/tmp/remotion-api.log"
STUDIO_URL="http://localhost:3000"
API_HEALTH_URL="http://localhost:3030/health"

notify() {
  if command -v notify-send >/dev/null 2>&1; then
    notify-send -i "$ICON_PATH" "Remotion Studio" "$1" || true
  fi
}

case "${1:-start}" in
  restart-api)
    notify "Reiniciando Remotion API (:3030)..."
    systemctl --user restart remotion-api.service
    sleep 3
    if curl -sf --max-time 5 "$API_HEALTH_URL" >/dev/null 2>&1; then
      notify "Remotion API (:3030) reiniciado y activo."
    else
      notify "Remotion API iniciando... revisa los logs si tarda más."
    fi
    exit 0
    ;;

  stop-studio)
    pkill -f "[r]emotion studio" >/dev/null 2>&1 || true
    notify "Remotion Studio (:3000) detenido. La API (:3030) sigue activa en segundo plano."
    exit 0
    ;;

  logs)
    exec x-terminal-emulator -e bash -c "echo '=== Remotion API & Studio Logs ==='; tail -n 60 -f '$API_LOG' '$STUDIO_LOG'"
    ;;

  start|*)
    # 1. Asegurar Remotion API (:3030) activa (systemd en Linux / launchd en macOS)
    if command -v systemctl >/dev/null 2>&1; then
      if ! systemctl --user is-active --quiet remotion-api.service; then
        systemctl --user start remotion-api.service || true
      fi
    elif [ "$(uname -s)" = "Darwin" ] && command -v launchctl >/dev/null 2>&1; then
      launchctl kickstart "gui/$(id -u)/com.nexus.remotion-api" >/dev/null 2>&1 || true
    fi

    # 2. Iniciar Remotion Studio (:3000) si no está escuchando
    if ! curl -sf --max-time 2 "$STUDIO_URL" >/dev/null 2>&1; then
      notify "Iniciando Remotion API (:3030) y Remotion Studio (:3000)..."
      cd "$REMOTION_DIR"
      NODE_ENV=development PORT=3000 nohup npx remotion studio --port 3000 > "$STUDIO_LOG" 2>&1 </dev/null &
      for _ in $(seq 1 30); do
        if curl -sf --max-time 1 "$STUDIO_URL" >/dev/null 2>&1; then
          break
        fi
        sleep 0.5
      done
    else
      notify "Remotion API (:3030) y Studio (:3000) activos. Abriendo navegador..."
    fi

    # 3. Abrir Remotion Studio en el navegador predeterminado
    if [ "$(uname -s)" = "Darwin" ]; then
      open "$STUDIO_URL" >/dev/null 2>&1 &
    elif command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$STUDIO_URL" >/dev/null 2>&1 &
    fi
    ;;
esac
