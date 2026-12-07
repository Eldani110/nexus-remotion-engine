# Nexus Remotion Engine

Motor local de renderizado de video, diseño gráfico declarativo, banco de fondos IA, recorte de sujetos y super-resolución local (Waifu2x ONNX) para **Nexus Agents**.

Diseñado para **replicarse en 1 comando** en cualquier PC (Ubuntu/Linux, macOS o Windows) y **actualizarse sin conflictos** manteniendo intactos los archivos locales de cada equipo (`.env`, `media/`, `out/`, `models/` y `src/custom/`).

---

## Instalación en un PC nuevo (1 comando)

### Ubuntu / Debian / Linux y macOS
```bash
curl -fsSL https://raw.githubusercontent.com/Eldani110/nexus-remotion-engine/main/scripts/install.sh | bash
```

### Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/Eldani110/nexus-remotion-engine/main/scripts/install.ps1 | iex
```

El instalador automáticamente:
1. Verifica `git`, `Node.js >= 20`, `npm` y `ffmpeg`.
2. Clona el repositorio en `~/nexus-remotion` (o `%USERPROFILE%\nexus-remotion` en Windows).
3. Instala las dependencias exactas con `npm ci` (sin CUDA en PCs sin NVIDIA).
4. Instala el Chromium headless de Remotion (`npx remotion browser ensure`).
5. Genera un `.env` local con una `REMOTION_API_KEY` única para ese equipo y crea las carpetas de trabajo.
6. Registra e inicia el servicio automático (`systemd --user` en Linux, `LaunchAgent` en macOS, Tarea Programada en Windows).

Al terminar te muestra en pantalla la **URL** (`http://localhost:3030`) y tu **`REMOTION_API_KEY`** lista para pegar en **Nexus Agents → Integraciones → Remotion**.

---

## Cómo actualizar otros PCs cuando agregas nuevas herramientas

Cuando agregas una nueva herramienta o mejora al motor base y haces `git push` a `main`, cualquier otro PC se actualiza con **un solo comando**:

```bash
cd ~/nexus-remotion && npm run update
```

O de forma remota/API (si no hay renders en curso):
- Consultar versión disponible: `GET /system/version`
- Aplicar actualización segura: `POST /system/update`

### ¿Qué toca y qué respeta `npm run update`?
- ✅ **Actualiza**: motor de API (`server/`), plantillas de diseño y video (`src/`), nuevas herramientas IA y dependencias (`package-lock.json` → ejecuta `npm ci` solo si cambiaron) y reinicia el servicio local.
- 🔒 **Nunca toca ni borra**: `.env` (claves privadas de ese PC), `media/` (recortes, fondos, música, SFX), `out/` (videos/imágenes renderizados), `models/` (modelos Whisper/Waifu2x descargados) ni `src/custom/` (composiciones personalizadas locales).

---

## Comandos útiles

| Comando | Descripción |
| :--- | :--- |
| `npm run api` | Inicia la API de Remotion en `:3030` |
| `npm run dev` | Abre Remotion Studio visual en `:3000` |
| `npm run setup` | Regenera carpetas locales y `.env` si falta |
| `npm run update` | Descarga últimas mejoras base y reinicia el servicio |
| `node scripts/update.mjs --check` | Comprueba si hay actualizaciones disponibles sin aplicarlas |
