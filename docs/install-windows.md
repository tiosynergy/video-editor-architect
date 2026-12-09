# Install on Windows

[Español](install-windows.es.md) · [Русский](install-windows.ru.md) · [macOS](install-macos.md)

Checked on 2026-12-09. Sources in [research-sources.md](research-sources.md). Commands are for **PowerShell**. Open a **new** terminal after each install so the PATH updates.

## Before you start

- **Windows 10 1809+ or Windows 11, x64.** Remotion renders on Windows x64 only; Windows on ARM is not supported by Remotion.
- About 2 GB free for the programs and the small speech model (another ~3.1 GB if you add large-v3 later), plus room for your videos.
- `winget` comes with current Windows (App Installer). Chocolatey and Scoop work too; the winget IDs are below.

## The order

1. [Git](#1-git-for-windows) and [Node.js 24](#2-nodejs-24): the installer cannot run without them.
2. [The project](#3-the-project): clone it and run `npm ci`.
3. [`npm run setup`](#4-the-quick-way-npm-run-setup): installs ffmpeg, whisper.cpp with the small model and the rest. Steps 5–11 do the same by hand.
4. [Check](#12-check): `npx tsx tools/doctor.ts`.
5. [MG-Studio](#13-mg-studio): the editor in your browser.
6. [Claude Code and sign-in](#14-claude-code-and-sign-in), then plugins and `/start`.

## Two ways to run it

**A. Native Windows (simplest).** Everything below. Important: **Claude Code's sandbox does not run on native Windows.** Claude Code's docs say so directly: "On native Windows, Claude Code runs commands unsandboxed." The project's rules still apply (no keys, no spending without your yes, originals untouched), but nothing at the OS level enforces them. Keep the `deny` and `ask` permissions in `.claude/settings.json` and read what the agent proposes before saying yes.

**B. WSL2 (recommended if you want the sandbox).** The sandbox runs on macOS, Linux and WSL2 (not WSL1). Inside WSL2 you follow Linux steps: install Claude Code with `curl -fsSL https://claude.ai/install.sh | bash`, the sandbox needs `bubblewrap` and `socat`, Remotion needs glibc 2.35+ and its Linux packages, and whisper.cpp has Ubuntu x64 builds in its releases. Keep the project inside the Linux filesystem (for example `~/my-editor`), not under `/mnt/c`. A full WSL2 guide is **not written yet**; this page covers native Windows.

## 1. Git for Windows

```powershell
winget install --id Git.Git -e
```

Claude Code uses Git Bash for its Bash tool; without Git for Windows it falls back to PowerShell. The project's `public/` folder uses **symlinks**: before cloning, turn on Windows **Developer Mode** (Settings → System → For developers) and run:

```powershell
git config --global core.symlinks true
```

If you already cloned, clone again after this.

## 2. Node.js 24

```powershell
winget install --id OpenJS.NodeJS.LTS -e
node -v
```

The project needs Node 24 or newer. When the LTS line moves to Node 26, `winget` will install 26: it meets the requirement but this template was **not tested** on it. To stay on 24, add `--version` with a 24.x number or use a version manager such as fnm.

## 3. The project

Open a new terminal (so `git` and `node` are found) and run:

```powershell
git clone https://github.com/tiosynergy/video-editor-architect.git my-editor
cd my-editor
npm ci
```

`npm ci` installs the project's dependencies and creates the links in `public/` by itself.

## 4. The quick way: `npm run setup`

In the project folder:

```powershell
npm run setup          # shows the plan: what is missing, the command for each piece and how much it downloads
npm run setup -- --yes # installs it, step by step
```

It installs only what is missing, in this order: ffmpeg (`Gyan.FFmpeg`) and uv with `winget` (it accepts the source and package agreements for you); the Python `.venv` with the OCR and face packages; the OFL fonts; whisper.cpp from the official zip of the `ggml-org/whisper.cpp` releases, unzipped under `%USERPROFILE%\.cache\video-editor\whisper`, with `EDITOR_WHISPER_CLI` and `EDITOR_VAD_CLI` set for your user (`setx`, no admin); the silero VAD; yt-dlp and Chrome with `winget`; Playwright's Chromium; and last the whisper **small** model (about 0.5 GB, understands Russian and Ukrainian too).

**large-v3** (about 3.1 GB, more accurate than small) is not part of the default install. Add it on its own:

```powershell
npx tsx tools/install.ts --solo modelo-whisper --si
```

To be comfortable with it you need an 8+ core CPU (or an NVIDIA GPU with 6+ GB and a CUDA build of whisper.cpp), an SSD and 16 GB of RAM; on 4 cores with an HDD, 3 minutes of video take about 20 minutes. If large-v3 is downloaded and `creator.json` → `transcripcion.modelo_local` picks nothing, the tools use it; otherwise small. On a slow PC you can transcribe in the cloud (Grok or Groq, paid; see `CLAUDE.md` → "Транскрипция").

Each step is checked right after, and it ends with "готово X из Y (пропущено Z)" and what to do next. `--solo uv,venv` limits it to some pieces. It never asks for admin rights on its own and never touches your keys. Node is only mentioned (it is what runs the installer). When it finishes, **open a new terminal** so the PATH and the new variables are seen, and go to the [check](#12-check). Remember: on native Windows Claude Code has no sandbox, so read the plan before saying yes.

Steps 5–11 below do the same by hand; if `npm run setup` went through, skip them.

## 5. ffmpeg and ffprobe

```powershell
winget install --id Gyan.FFmpeg -e
ffmpeg -version
ffprobe -version
```

The gyan.dev builds include `ffmpeg`, `ffprobe` and `ffplay` (GPLv3). Lighter build: `Gyan.FFmpeg.Essentials`. Chocolatey: `choco install ffmpeg`.

## 6. whisper.cpp

There is no winget package. Download the official Windows build from the GitHub releases of `ggml-org/whisper.cpp`:

- Since `v1.9.3`, the tagged releases (for example `v1.9.5`) have no files attached. The Windows zips are on the build releases named `b<number>`.
- CPU: `whisper-bin-x64.zip`.
- NVIDIA GPU: `whisper-bin-win-cuda-12.4.0-x64.zip` (or the 11.8.0 one for older drivers). These names change between builds; older builds called them `whisper-cublas-12.4.0-bin-x64.zip`.

Unzip it to a folder such as `C:\Tools\whisper`. The `Release\` folder contains **`whisper-cli.exe`** and **`whisper-vad-speech-segments.exe`**, plus the `ggml*.dll` files they need. Keep them together and add that folder to your PATH, or point the tools at them:

```powershell
setx EDITOR_WHISPER_CLI "C:\Tools\whisper\Release\whisper-cli.exe"
setx EDITOR_VAD_CLI "C:\Tools\whisper\Release\whisper-vad-speech-segments.exe"
```

whisper.cpp is MIT.

## 7. The speech models

The tools look for the models in one folder: `%USERPROFILE%\.cache\video-editor\models` (set another with `EDITOR_MODELOS`). Official Hugging Face files:

- **small** (about 0.5 GB, multilingual: Russian, Ukrainian, Spanish, English and more), the default: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
- **Silero VAD v5.1.2** (under 1 MB, required): https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
- Optional **large-v3** (about 3.1 GB, more accurate but heavy; PC requirements in [step 4](#4-the-quick-way-npm-run-setup)): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin

```powershell
mkdir "$HOME\.cache\video-editor\models"
cd "$HOME\.cache\video-editor\models"
curl.exe -L -O https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
curl.exe -L -O https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

Use `curl.exe`, not `curl` (in PowerShell, `curl` can be an alias of `Invoke-WebRequest`). If the models live in another folder, set it: `setx EDITOR_MODELOS "D:\models"`. `EDITOR_WHISPER_MODELO` points at one specific model file and **overrides** the small/large-v3 choice, so only set it if you always want that exact file.

You can pin the model in `creator.json` → `"transcripcion": {"modelo_local": "small"}` (or `"large-v3"`). The spoken language of your reels goes in `creator.json` → `idioma_voz` (`ru`, `uk`, `es`, `en` or `auto`).

## 8. uv and Python 3.12

```powershell
winget install --id astral-sh.uv -e
uv python install 3.12
```

Alternative installer: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`.

In the project, create the environment with `uv venv .venv --python 3.12` and install the pinned packages with `uv pip install --python .venv\Scripts\python.exe -r tools/py/requirements.txt` (`doctor.ts` prints the same line). On Windows the Python engine is the only one (`EDITOR_VISION=python` is implied).

## 9. Text and face recognition without Apple Vision

On macOS the project uses Apple Vision (Swift) for OCR and face tracking. On Windows there is no Apple Vision and no Swift toolchain for it, so text and face recognition run in **Python inside the project's `.venv`**:

- **RapidOCR** for OCR (Apache-2.0). It needs an inference engine installed next to it: `rapidocr` plus `onnxruntime`. It reads Latin script only: check Cyrillic text on screens and in subtitles by eye.
- **MediaPipe** for face detection (Apache 2.0). Version 1.1.0 has `win_amd64` wheels.

Both come from `tools/py/requirements.txt` in step 8. Results can differ slightly from Apple Vision; if a stage is not available on Windows yet, `doctor.ts` and the agent say so.

## 10. yt-dlp

Only needed to download reels (yours or the reference creators you name).

```powershell
winget install --id yt-dlp.yt-dlp -e
```

## 11. Chrome, Playwright and fonts

- Remotion downloads its own Chrome Headless Shell (Windows x64) on the first render. To fetch it early: `npx remotion browser ensure`.
- The screen-demo recorder uses Google Chrome and Playwright's Chromium:

```powershell
winget install --id Google.Chrome -e
npx playwright install chromium
```

Playwright stores its browsers in `%USERPROFILE%\AppData\Local\ms-playwright`. The OFL subtitle fonts (with Cyrillic) come from `npx tsx tools/install.ts --solo fuentes --si`.

## 12. Check

```powershell
npx tsx tools/doctor.ts
```

It checks everything and tells you what is missing, with the command for each piece. large-v3 is only a warning there: not having it is fine when small is there.

## 13. MG-Studio

MG-Studio is the editor's local interface in your browser (from raw video to the finished MP4). Install its dependencies once, then start it:

```powershell
npm run ui:install   # once, and after each repository update
npm run ui           # every time
```

Open http://127.0.0.1:3000. The server only answers this computer. While it runs, the terminal is busy; stop it with `Ctrl+C`. More in [ui/README.md](../ui/README.md). Editing a reel in words from MG-Studio goes through Claude Code, so do the next step too.

## 14. Claude Code and sign-in

```powershell
irm https://claude.ai/install.ps1 | iex
```

Or `winget install Anthropic.ClaudeCode` (winget installs don't auto-update: `winget upgrade Anthropic.ClaudeCode`). No admin rights needed. Open a new terminal, go to the project folder and run:

```powershell
claude
```

The first time, Claude Code asks you to sign in: a browser opens, sign in with your Claude account (Pro or Max plan) or Claude Console and come back to the terminal. To switch accounts later, type `/login` inside Claude Code. Then accept the folder trust dialog.

## 15. Plugins and your first reel

Install the recommended plugins: [skills.md](skills.md). Note: HyperFrames and BRAG have no official Windows support statement (not verified), and Motion Architect's installer is macOS and Linux only.

Inside Claude Code type `/start`: it asks your language and walks you through the setup.

## What is different from macOS

- No sandbox on native Windows (use WSL2 if you want it).
- No Apple Vision: OCR and face use RapidOCR and MediaPipe in Python.
- whisper.cpp comes from the release zips (on macOS, from Homebrew).
- The native window recorder (`tools/recorder/window.ts`) relies on macOS screen capture; on Windows, record demos with the web recorder (Chrome + Playwright). Whether `window.ts` runs on Windows is not verified.
- Paths use `\`; the tools take care of it, but write paths in quotes if they have spaces.
