# Instalar en macOS

[English](install-macos.md) · [Windows](install-windows.es.md)

Revisado el 2026-12-09 leyendo el instalador y las fórmulas de Homebrew; para esta revisión los pasos no se corrieron en una Mac. Fuentes en [research-sources.md](research-sources.md).

## Antes de empezar

- **macOS 15 (Sequoia) o más nuevo.** Remotion no soporta versiones anteriores.
- Sirve igual con Apple Silicon o Intel.
- Unos 2 GB libres para los programas y el modelo de voz small (otros ~3.1 GB si luego agregas large-v3), más el espacio de tus videos.

## El orden

1. [Xcode Command Line Tools](#1-xcode-command-line-tools) (traen Git), [Homebrew](#2-homebrew) y [Node.js 24](#3-nodejs-24): sin ellos el instalador no corre.
2. [El proyecto](#4-el-proyecto): clonarlo y correr `npm ci`.
3. [`npm run setup`](#5-la-vía-rápida-npm-run-setup): instala ffmpeg, whisper.cpp con el modelo small y lo demás. Los pasos 6–12 hacen lo mismo a mano.
4. [Revisión](#13-revisión): `npx tsx tools/doctor.ts`.
5. [MG-Studio](#14-mg-studio): el editor en tu navegador.
6. [Claude Code e inicio de sesión](#15-claude-code-e-inicio-de-sesión), luego permisos, plugins y `/start`.

## 1. Xcode Command Line Tools

```bash
xcode-select --install
```

macOS te abre una ventana para aceptar la licencia. Traen Git y `swiftc`: el seguimiento de cara, el OCR y algunas mediciones de estilo usan Apple Vision con programas chicos en Swift (`tools/vision/`). Sin Swift esas etapas corren con el motor de Python.

## 2. Homebrew

Si no lo tienes, instálalo desde https://brew.sh (te pide tu contraseña). Todo lo de abajo lo usa.

## 3. Node.js 24

El proyecto pide Node 24 o más.

```bash
brew install node@24
```

`node@24` no se enlaza solo, así que agrégalo a tu PATH (ruta de Apple Silicon; en Intel es `/usr/local/opt/node@24/bin`):

```bash
echo 'export PATH="/opt/homebrew/opt/node@24/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
node -v
```

También sirve `brew install node` (el Node más nuevo) o un gestor de versiones (nvm, fnm, Volta), mientras `node -v` diga 24 o más; versiones más nuevas que 24 no se probaron.

## 4. El proyecto

```bash
git clone https://github.com/tiosynergy/video-editor-architect.git mi-editor
cd mi-editor
npm ci
```

`npm ci` instala las dependencias del proyecto y crea solo los enlaces de `public/`.

## 5. La vía rápida: `npm run setup`

En la carpeta del proyecto:

```bash
npm run setup          # muestra el plan: qué falta, el comando de cada cosa y cuánto baja
npm run setup -- --yes # lo instala, paso a paso
```

Solo instala lo que falta, en este orden: ffmpeg y uv con Homebrew; el `.venv` de Python con los paquetes de OCR y cara; las fuentes OFL; whisper.cpp con Homebrew (`brew install whisper.cpp`); el VAD silero; yt-dlp y Chrome con Homebrew; el Chromium de Playwright; compila Apple Vision si hay `swiftc`; y al final el modelo **small** de whisper (unos 0.5 GB, entiende también ruso y ucraniano).

**large-v3** (unos 3.1 GB, más preciso que small) no entra en la instalación por defecto. Se instala aparte:

```bash
npx tsx tools/install.ts --solo modelo-whisper --si
```

Para trabajar cómodo con él necesitas un procesador de 8 núcleos o más (Apple Silicon Pro/Max o parecido), un SSD y 16 GB de memoria; con 4 núcleos y disco HDD, 3 minutos de video tardan unos 20 minutos. Si large-v3 está bajado y `creator.json` → `transcripcion.modelo_local` no elige nada, las herramientas lo usan; si no, small. En una máquina lenta puedes transcribir en la nube (Grok o Groq, de pago; ver `CLAUDE.md` → «Транскрипция»).

Cada paso se revisa al terminar, y al final dice «готово X из Y (пропущено Z)» y qué sigue. `--solo uv,venv` lo limita a algunas piezas. Nunca usa `sudo` y nunca toca tus llaves. Lo que pide tu contraseña te lo imprime para que lo corras tú: Homebrew (si no lo tienes) y `xcode-select --install`. Luego pasa a la [revisión](#13-revisión).

Los pasos 6–12 de abajo hacen lo mismo a mano; si `npm run setup` salió bien, sáltatelos.

## 6. ffmpeg y ffprobe

```bash
brew install ffmpeg
```

Instala `ffmpeg` y `ffprobe`. Remotion trae su propio FFmpeg chico para renderizar, pero las demás herramientas usan el del sistema.

## 7. whisper.cpp

```bash
brew install whisper.cpp
```

(1.9.6 el 2026-12-09; el nombre viejo `whisper-cpp` todavía funciona). Instala `whisper-cli` y `whisper-vad-speech-segments`; necesitas los dos. Homebrew instala la versión más nueva; los tiempos de palabra se calibraron con whisper.cpp 1.8.4, y `doctor.ts` te avisa. whisper.cpp es MIT. La transcripción corre en tu Mac; no se sube nada.

## 8. Los modelos de voz

Las herramientas buscan los modelos en una carpeta: `~/.cache/video-editor/models` (otra con `EDITOR_MODELOS`). Archivos oficiales en Hugging Face:

- **small** (unos 0.5 GB, multilingüe: ruso, ucraniano, español, inglés y más), el de por defecto: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
- **VAD Silero v5.1.2** (menos de 1 MB, obligatorio): https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
- Opcional, **large-v3** (unos 3.1 GB, más preciso pero pesado; lo que pide a la máquina está en el [paso 5](#5-la-vía-rápida-npm-run-setup)): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin

```bash
mkdir -p ~/.cache/video-editor/models && cd ~/.cache/video-editor/models
curl -L -O https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
curl -L -O https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

`EDITOR_WHISPER_MODELO` apunta a un archivo de modelo concreto y **manda** sobre la elección entre small y large-v3, así que fíjala solo si siempre quieres ese archivo; `EDITOR_VAD_CLI` solo hace falta si `whisper-vad-speech-segments` no está junto a `whisper-cli`. Puedes fijar el modelo en `creator.json` → `"transcripcion": {"modelo_local": "small"}` (o `"large-v3"`).

## 9. uv y Python 3.12

```bash
brew install uv
uv python install 3.12
```

Otra opción: `curl -LsSf https://astral.sh/uv/install.sh | sh`. En el proyecto, crea el entorno con `uv venv .venv --python 3.12`; luego instala los paquetes de Python con sus versiones fijas: `uv pip install --python .venv/bin/python -r tools/py/requirements.txt` (`doctor.ts` te da la misma línea). Si sus binarios están compilados se usa Apple Vision; `EDITOR_VISION=python` fuerza el motor de Python (RapidOCR + MediaPipe) y `EDITOR_VISION=vision` fuerza Apple Vision.

## 10. yt-dlp

Solo hace falta para bajar reels (los tuyos o los de los creadores que nombres como referencia).

```bash
brew install yt-dlp
```

## 11. Chrome, Playwright y fuentes

- Remotion baja su propio Chrome Headless Shell en el primer render; no tienes que hacer nada. Si quieres, bájalo antes con `npx remotion browser ensure`.
- El grabador de demos usa Google Chrome y el Chromium de Playwright:

```bash
brew install --cask google-chrome
npx playwright install chromium
```

Las fuentes OFL de los subtítulos (con cirílico) las baja `npx tsx tools/install.ts --solo fuentes --si`.

## 12. Apple Vision

Con el `swiftc` del paso 1, compila los programas de Swift:

```bash
bash tools/vision/build.sh ocr mask
bash tools/vision/build-face.sh
bash tools/vision/build-crop.sh
```

Los binarios quedan en `tools/bin/` y no se suben a git.

## 13. Revisión

```bash
npx tsx tools/doctor.ts
```

Revisa todo y te dice qué falta, con el comando de cada cosa. large-v3 ahí es solo un aviso: no tenerlo está bien si tienes small.

## 14. MG-Studio

MG-Studio es la interfaz local del editor en tu navegador (del crudo al MP4 final). Instala sus dependencias una vez y luego arráncalo:

```bash
npm run ui:install   # una vez, y después de cada actualización del repo
npm run ui           # cada vez
```

Abre http://127.0.0.1:3000. El servidor solo le responde a esta computadora. Mientras corre, la terminal queda ocupada; se detiene con `Ctrl+C`. Más en [ui/README.md](../ui/README.md). Editar un reel con palabras desde MG-Studio pasa por Claude Code, así que haz también el paso siguiente.

## 15. Claude Code e inicio de sesión

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

O `brew install --cask claude-code` (con Homebrew no se actualiza solo; corre `brew upgrade claude-code`). Claude Code pide macOS 13 o más, pero Remotion pide 15. Abre una terminal nueva, entra a la carpeta del proyecto y corre:

```bash
claude
```

La primera vez, Claude Code te pide iniciar sesión: se abre el navegador, entra con tu cuenta de Claude (plan Pro o Max) o de Claude Console y vuelve a la terminal. Para cambiar de cuenta después, escribe `/login` dentro de Claude Code. Luego acepta el aviso de confianza de la carpeta.

## 16. Permisos de pantalla

El grabador de pantalla y la captura de ventanas necesitan el permiso de **Grabación de pantalla** para tu terminal (Ajustes del Sistema → Privacidad y seguridad). macOS te lo pide la primera vez.

## 17. El sandbox

En macOS el proyecto corre cada comando de Bash dentro del sandbox de Claude Code (configurado en `.claude/settings.json`). Chrome, la GPU y Apple Vision no funcionan ahí adentro, así que los comandos de render, transcripción, cara y QA están en `excludedCommands` y van solos en su llamada de Bash. Si algo falla por el sandbox, el agente te dice qué restricción tocó; cambiarlo es decisión tuya.

## 18. Plugins y tu primer reel

Instala los plugins recomendados: [skills.es.md](skills.es.md). Dentro de Claude Code escribe `/start`: te pregunta el idioma y te guía en la configuración.
