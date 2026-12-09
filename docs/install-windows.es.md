# Instalar en Windows

[English](install-windows.md) · [Русский](install-windows.ru.md) · [macOS](install-macos.es.md)

Revisado el 2026-12-09. Fuentes en [research-sources.md](research-sources.md). Los comandos son para **PowerShell**. Abre una terminal **nueva** después de cada instalación para que se actualice el PATH.

## Antes de empezar

- **Windows 10 1809+ o Windows 11, x64.** Remotion solo renderiza en Windows x64; Windows en ARM no tiene soporte de Remotion.
- Unos 2 GB libres para los programas y el modelo de voz small (otros ~3.1 GB si luego agregas large-v3), más el espacio de tus videos.
- `winget` ya viene en Windows (Instalador de aplicaciones). Chocolatey y Scoop también sirven; abajo van los IDs de winget.

## El orden

1. [Git](#1-git-para-windows) y [Node.js 24](#2-nodejs-24): sin ellos el instalador no corre.
2. [El proyecto](#3-el-proyecto): clonarlo y correr `npm ci`.
3. [`npm run setup`](#4-la-vía-rápida-npm-run-setup): instala ffmpeg, whisper.cpp con el modelo small y lo demás. Los pasos 5–11 hacen lo mismo a mano.
4. [Revisión](#12-revisión): `npx tsx tools/doctor.ts`.
5. [MG-Studio](#13-mg-studio): el editor en tu navegador.
6. [Claude Code e inicio de sesión](#14-claude-code-e-inicio-de-sesión), luego los plugins y `/start`.

## Dos formas de correrlo

**A. Windows nativo (lo más simple).** Todo lo de esta página. Importante: **el sandbox de Claude Code no corre en Windows nativo.** La documentación de Claude Code lo dice tal cual: en Windows nativo, Claude Code corre los comandos sin sandbox. Las reglas del proyecto siguen (nada de llaves, nada de gastos sin tu sí, los originales no se tocan), pero el sistema operativo no las hace cumplir. Deja los permisos `deny` y `ask` de `.claude/settings.json` y lee lo que te propone el agente antes de decir que sí.

**B. WSL2 (lo recomendado si quieres sandbox).** El sandbox corre en macOS, Linux y WSL2 (no en WSL1). Dentro de WSL2 sigues pasos de Linux: instalas Claude Code con `curl -fsSL https://claude.ai/install.sh | bash`, el sandbox pide `bubblewrap` y `socat`, Remotion pide glibc 2.35+ y sus paquetes de Linux, y whisper.cpp tiene builds para Ubuntu x64 en sus releases. Deja el proyecto dentro del sistema de archivos de Linux (por ejemplo `~/mi-editor`), no en `/mnt/c`. La guía completa de WSL2 **todavía no está escrita**; esta página cubre Windows nativo.

## 1. Git para Windows

```powershell
winget install --id Git.Git -e
```

Claude Code usa Git Bash para su herramienta de Bash; sin Git para Windows usa PowerShell. La carpeta `public/` del proyecto usa **symlinks**: antes de clonar, prende el **Modo de desarrollador** de Windows (Configuración → Sistema → Para programadores) y corre:

```powershell
git config --global core.symlinks true
```

Si ya habías clonado, vuelve a clonar después de esto.

## 2. Node.js 24

```powershell
winget install --id OpenJS.NodeJS.LTS -e
node -v
```

El proyecto pide Node 24 o más. Cuando la LTS pase a Node 26, `winget` te va a instalar 26: cumple el requisito, pero la plantilla **no se probó** con esa versión. Para quedarte en 24, agrega `--version` con un número 24.x o usa un gestor de versiones como fnm.

## 3. El proyecto

Abre una terminal nueva (para que aparezcan `git` y `node`) y corre:

```powershell
git clone https://github.com/tiosynergy/video-editor-architect.git mi-editor
cd mi-editor
npm ci
```

`npm ci` instala las dependencias del proyecto y crea solo los enlaces de `public/`.

## 4. La vía rápida: `npm run setup`

En la carpeta del proyecto:

```powershell
npm run setup          # muestra el plan: qué falta, el comando de cada cosa y cuánto baja
npm run setup -- --yes # lo instala, paso a paso
```

Solo instala lo que falta, en este orden: ffmpeg (`Gyan.FFmpeg`) y uv con `winget` (acepta por ti los acuerdos del origen y del paquete); el `.venv` de Python con los paquetes de OCR y cara; las fuentes OFL; whisper.cpp del zip oficial de las releases de `ggml-org/whisper.cpp`, descomprimido en `%USERPROFILE%\.cache\video-editor\whisper`, con `EDITOR_WHISPER_CLI` y `EDITOR_VAD_CLI` fijadas para tu usuario (`setx`, sin administrador); el VAD silero; yt-dlp y Chrome con `winget`; el Chromium de Playwright; y al final el modelo **small** de whisper (unos 0.5 GB, entiende también ruso y ucraniano).

**large-v3** (unos 3.1 GB, más preciso que small) no entra en la instalación por defecto. Se instala aparte:

```powershell
npx tsx tools/install.ts --solo modelo-whisper --si
```

Para trabajar cómodo con él necesitas un procesador de 8 núcleos o más (o una tarjeta NVIDIA de 6 GB o más con un build de whisper.cpp para CUDA), un SSD y 16 GB de memoria; con 4 núcleos y disco HDD, 3 minutos de video tardan unos 20 minutos. Si large-v3 está bajado y `creator.json` → `transcripcion.modelo_local` no elige nada, las herramientas lo usan; si no, small. En una PC lenta puedes transcribir en la nube (Grok o Groq, de pago; ver `CLAUDE.md` → «Транскрипция»).

Cada paso se revisa al terminar, y al final dice «готово X из Y (пропущено Z)» y qué sigue. `--solo uv,venv` lo limita a algunas piezas. Nunca pide permisos de administrador por su cuenta y nunca toca tus llaves. Node solo se avisa (es lo que corre el instalador). Al terminar, **abre una terminal nueva** para que se vean el PATH y las variables nuevas, y pasa a la [revisión](#12-revisión). Recuerda: en Windows nativo Claude Code no tiene sandbox, así que lee el plan antes de decir que sí.

Los pasos 5–11 de abajo hacen lo mismo a mano; si `npm run setup` salió bien, sáltatelos.

## 5. ffmpeg y ffprobe

```powershell
winget install --id Gyan.FFmpeg -e
ffmpeg -version
ffprobe -version
```

Las builds de gyan.dev traen `ffmpeg`, `ffprobe` y `ffplay` (GPLv3). La build ligera es `Gyan.FFmpeg.Essentials`. Con Chocolatey: `choco install ffmpeg`.

## 6. whisper.cpp

No hay paquete en winget. Baja la build oficial para Windows de los releases de GitHub de `ggml-org/whisper.cpp`:

- Desde `v1.9.3`, los releases con etiqueta (por ejemplo `v1.9.5`) no traen archivos. Los zips de Windows están en los releases de build que se llaman `b<número>`.
- CPU: `whisper-bin-x64.zip`.
- GPU NVIDIA: `whisper-bin-win-cuda-12.4.0-x64.zip` (o el de 11.8.0 para drivers viejos). Los nombres cambian entre builds; en builds anteriores se llamaban `whisper-cublas-12.4.0-bin-x64.zip`.

Descomprímelo en una carpeta como `C:\Tools\whisper`. La carpeta `Release\` trae **`whisper-cli.exe`** y **`whisper-vad-speech-segments.exe`**, más los `ggml*.dll` que necesitan. Déjalos juntos y agrega esa carpeta al PATH, o dile a las herramientas dónde están:

```powershell
setx EDITOR_WHISPER_CLI "C:\Tools\whisper\Release\whisper-cli.exe"
setx EDITOR_VAD_CLI "C:\Tools\whisper\Release\whisper-vad-speech-segments.exe"
```

whisper.cpp es MIT.

## 7. Los modelos de voz

Las herramientas buscan los modelos en una carpeta: `%USERPROFILE%\.cache\video-editor\models` (otra con `EDITOR_MODELOS`). Archivos oficiales en Hugging Face:

- **small** (unos 0.5 GB, multilingüe: ruso, ucraniano, español, inglés y más), el de por defecto: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
- **VAD Silero v5.1.2** (menos de 1 MB, obligatorio): https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
- Opcional, **large-v3** (unos 3.1 GB, más preciso pero pesado; lo que pide a la PC está en el [paso 4](#4-la-vía-rápida-npm-run-setup)): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin

```powershell
mkdir "$HOME\.cache\video-editor\models"
cd "$HOME\.cache\video-editor\models"
curl.exe -L -O https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
curl.exe -L -O https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

Usa `curl.exe`, no `curl` (en PowerShell, `curl` puede ser un alias de `Invoke-WebRequest`). Si los modelos están en otra carpeta, fíjala: `setx EDITOR_MODELOS "D:\modelos"`. `EDITOR_WHISPER_MODELO` apunta a un archivo de modelo concreto y **manda** sobre la elección entre small y large-v3, así que fíjala solo si siempre quieres ese archivo.

Puedes fijar el modelo en `creator.json` → `"transcripcion": {"modelo_local": "small"}` (o `"large-v3"`). El idioma que hablas en tus reels va en `creator.json` → `idioma_voz` (`ru`, `uk`, `es`, `en` o `auto`).

## 8. uv y Python 3.12

```powershell
winget install --id astral-sh.uv -e
uv python install 3.12
```

Otro instalador: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`.

En el proyecto, crea el entorno con `uv venv .venv --python 3.12` e instala los paquetes con sus versiones fijas: `uv pip install --python .venv\Scripts\python.exe -r tools/py/requirements.txt` (`doctor.ts` te da la misma línea). En Windows el único motor es el de Python (`EDITOR_VISION=python` va implícito).

## 9. Reconocer texto y cara sin Apple Vision

En macOS el proyecto usa Apple Vision (Swift) para el OCR y el seguimiento de cara. En Windows no hay Apple Vision ni Swift para eso, así que el texto y la cara se reconocen con **Python dentro del `.venv` del proyecto**:

- **RapidOCR** para el OCR (Apache-2.0). Necesita un motor de inferencia junto a él: `rapidocr` más `onnxruntime`. Solo lee alfabeto latino: el texto en cirílico de pantallas y subtítulos revísalo a ojo.
- **MediaPipe** para detectar la cara (Apache 2.0). La versión 1.1.0 trae wheels para `win_amd64`.

Los dos salen de `tools/py/requirements.txt` en el paso 8. Los resultados pueden variar un poco respecto a Apple Vision; si una etapa todavía no está lista en Windows, `doctor.ts` y el agente te lo dicen.

## 10. yt-dlp

Solo hace falta para bajar reels (los tuyos o los de los creadores que nombres como referencia).

```powershell
winget install --id yt-dlp.yt-dlp -e
```

## 11. Chrome, Playwright y fuentes

- Remotion baja su propio Chrome Headless Shell (Windows x64) en el primer render. Si quieres bajarlo antes: `npx remotion browser ensure`.
- El grabador de demos usa Google Chrome y el Chromium de Playwright:

```powershell
winget install --id Google.Chrome -e
npx playwright install chromium
```

Playwright guarda sus navegadores en `%USERPROFILE%\AppData\Local\ms-playwright`. Las fuentes OFL de los subtítulos (con cirílico) las baja `npx tsx tools/install.ts --solo fuentes --si`.

## 12. Revisión

```powershell
npx tsx tools/doctor.ts
```

Revisa todo y te dice qué falta, con el comando de cada cosa. large-v3 ahí es solo un aviso: no tenerlo está bien si tienes small.

## 13. MG-Studio

MG-Studio es la interfaz local del editor en tu navegador (del crudo al MP4 final). Instala sus dependencias una vez y luego arráncalo:

```powershell
npm run ui:install   # una vez, y después de cada actualización del repo
npm run ui           # cada vez
```

Abre http://127.0.0.1:3000. El servidor solo le responde a esta computadora. Mientras corre, la terminal queda ocupada; se detiene con `Ctrl+C`. Más en [ui/README.md](../ui/README.md). Editar un reel con palabras desde MG-Studio pasa por Claude Code, así que haz también el paso siguiente.

## 14. Claude Code e inicio de sesión

```powershell
irm https://claude.ai/install.ps1 | iex
```

O `winget install Anthropic.ClaudeCode` (con winget no se actualiza solo: `winget upgrade Anthropic.ClaudeCode`). No necesitas permisos de administrador. Abre una terminal nueva, entra a la carpeta del proyecto y corre:

```powershell
claude
```

La primera vez, Claude Code te pide iniciar sesión: se abre el navegador, entra con tu cuenta de Claude (plan Pro o Max) o de Claude Console y vuelve a la terminal. Para cambiar de cuenta después, escribe `/login` dentro de Claude Code. Luego acepta el aviso de confianza de la carpeta.

## 15. Plugins y tu primer reel

Instala los plugins recomendados: [skills.es.md](skills.es.md). Ojo: HyperFrames y BRAG no dicen oficialmente si soportan Windows (sin verificar), y el instalador de Motion Architect solo es para macOS y Linux.

Dentro de Claude Code escribe `/start`: te pregunta el idioma y te guía en la configuración.

## Qué cambia respecto a macOS

- No hay sandbox en Windows nativo (usa WSL2 si lo quieres).
- No hay Apple Vision: el OCR y la cara van con RapidOCR y MediaPipe en Python.
- whisper.cpp se instala del zip de las releases (en macOS, con Homebrew).
- El grabador de ventanas nativo (`tools/recorder/window.ts`) usa la captura de pantalla de macOS; en Windows graba las demos con el grabador web (Chrome + Playwright). Si `window.ts` corre en Windows está sin verificar.
- Las rutas usan `\`; las herramientas lo resuelven, pero pon entre comillas las rutas que tengan espacios.
