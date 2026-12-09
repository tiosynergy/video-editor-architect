# Install on macOS

[Español](install-macos.es.md) · [Windows](install-windows.md) · [Windows (русский)](install-windows.ru.md)

Checked on 2026-12-09 by reading the installer and the Homebrew formulas; the steps were not run on a Mac for this revision. Sources in [research-sources.md](research-sources.md).

## Before you start

- **macOS 15 (Sequoia) or newer.** Remotion does not support older versions.
- Apple Silicon or Intel both work.
- About 2 GB free for the programs and the small speech model (another ~3.1 GB if you add large-v3 later), plus room for your videos.

## The order

1. [Xcode Command Line Tools](#1-xcode-command-line-tools) (they bring Git), [Homebrew](#2-homebrew) and [Node.js 24](#3-nodejs-24): the installer cannot run without them.
2. [The project](#4-the-project): clone it and run `npm ci`.
3. [`npm run setup`](#5-the-quick-way-npm-run-setup): installs ffmpeg, whisper.cpp with the small model and the rest. Steps 6–12 do the same by hand.
4. [Check](#13-check): `npx tsx tools/doctor.ts`.
5. [MG-Studio](#14-mg-studio): the editor in your browser.
6. [Claude Code and sign-in](#15-claude-code-and-sign-in), then permissions, plugins and `/start`.

## 1. Xcode Command Line Tools

```bash
xcode-select --install
```

A macOS window asks you to accept the license. They bring Git and `swiftc`: face tracking, OCR and some style measurements use Apple Vision through small Swift programs (`tools/vision/`). Without Swift those stages run on the Python engine instead.

## 2. Homebrew

If you don't have it, install it from https://brew.sh (it asks for your password). Everything below uses it.

## 3. Node.js 24

The project requires Node 24 or newer.

```bash
brew install node@24
```

`node@24` is keg-only, so add it to your PATH (Apple Silicon path shown; on Intel it is `/usr/local/opt/node@24/bin`):

```bash
echo 'export PATH="/opt/homebrew/opt/node@24/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
node -v
```

`brew install node` (the newest Node) or a version manager (nvm, fnm, Volta) works too, as long as `node -v` says 24 or more; newer than 24 was not tested.

## 4. The project

```bash
git clone https://github.com/tiosynergy/video-editor-architect.git my-editor
cd my-editor
npm ci
```

`npm ci` installs the project's dependencies and creates the links in `public/` by itself.

## 5. The quick way: `npm run setup`

In the project folder:

```bash
npm run setup          # shows the plan: what is missing, the command for each piece and how much it downloads
npm run setup -- --yes # installs it, step by step
```

It installs only what is missing, in this order: ffmpeg and uv with Homebrew; the Python `.venv` with the OCR and face packages; the OFL fonts; whisper.cpp with Homebrew (`brew install whisper.cpp`); the silero VAD; yt-dlp and Chrome with Homebrew; Playwright's Chromium; it compiles Apple Vision if `swiftc` is there; and last the whisper **small** model (about 0.5 GB, understands Russian and Ukrainian too).

**large-v3** (about 3.1 GB, more accurate than small) is not part of the default install. Add it on its own:

```bash
npx tsx tools/install.ts --solo modelo-whisper --si
```

To be comfortable with it you need an 8+ core CPU (Apple Silicon M-series Pro/Max or similar), an SSD and 16 GB of RAM; on a 4-core machine with an HDD, 3 minutes of video take about 20 minutes. If large-v3 is downloaded and `creator.json` → `transcripcion.modelo_local` picks nothing, the tools use it; otherwise small. On a slow machine you can transcribe in the cloud (Grok or Groq, paid; see `CLAUDE.md` → "Транскрипция").

Each step is checked right after, and it ends with "готово X из Y (пропущено Z)" and what to do next. `--solo uv,venv` limits it to some pieces. It never uses `sudo` and never touches your keys. What needs your password, it prints for you to run: Homebrew itself (if you do not have it) and `xcode-select --install`. Then go to the [check](#13-check).

Steps 6–12 below do the same by hand; if `npm run setup` went through, skip them.

## 6. ffmpeg and ffprobe

```bash
brew install ffmpeg
```

It installs both `ffmpeg` and `ffprobe`. Remotion carries its own small FFmpeg for rendering, but the rest of the tools use the system one.

## 7. whisper.cpp

```bash
brew install whisper.cpp
```

(1.9.6 on 2026-12-09; the old name `whisper-cpp` still resolves). It installs `whisper-cli` and `whisper-vad-speech-segments`, both needed. Homebrew installs the newest version; the word timings were calibrated on whisper.cpp 1.8.4, and `doctor.ts` warns about that. whisper.cpp is MIT. The transcription runs on your Mac; nothing is uploaded.

## 8. The speech models

The tools look for the models in one folder: `~/.cache/video-editor/models` (set another with `EDITOR_MODELOS`). Official Hugging Face files:

- **small** (about 0.5 GB, multilingual: Russian, Ukrainian, Spanish, English and more), the default: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
- **Silero VAD v5.1.2** (under 1 MB, required): https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
- Optional **large-v3** (about 3.1 GB, more accurate but heavy; machine requirements in [step 5](#5-the-quick-way-npm-run-setup)): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin

```bash
mkdir -p ~/.cache/video-editor/models && cd ~/.cache/video-editor/models
curl -L -O https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
curl -L -O https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

`EDITOR_WHISPER_MODELO` points at one specific model file and **overrides** the small/large-v3 choice, so only set it if you always want that exact file; `EDITOR_VAD_CLI` is only needed if `whisper-vad-speech-segments` is not next to `whisper-cli`. You can pin the model in `creator.json` → `"transcripcion": {"modelo_local": "small"}` (or `"large-v3"`).

## 9. uv and Python 3.12

```bash
brew install uv
uv python install 3.12
```

Alternative: `curl -LsSf https://astral.sh/uv/install.sh | sh`. In the project, create the environment with `uv venv .venv --python 3.12`; then install the pinned Python packages with `uv pip install --python .venv/bin/python -r tools/py/requirements.txt` (`doctor.ts` prints the same line). Apple Vision is used by default when its binaries are compiled; `EDITOR_VISION=python` forces the Python engine (RapidOCR + MediaPipe) and `EDITOR_VISION=vision` forces Apple Vision.

## 10. yt-dlp

Only needed to download reels (yours or the reference creators you name).

```bash
brew install yt-dlp
```

## 11. Chrome, Playwright and fonts

- Remotion downloads its own Chrome Headless Shell on the first render; nothing to do. You can fetch it early with `npx remotion browser ensure`.
- The screen-demo recorder uses Google Chrome and Playwright's Chromium:

```bash
brew install --cask google-chrome
npx playwright install chromium
```

The OFL subtitle fonts (with Cyrillic) come from `npx tsx tools/install.ts --solo fuentes --si`.

## 12. Apple Vision

With `swiftc` from step 1, compile the Swift programs:

```bash
bash tools/vision/build.sh ocr mask
bash tools/vision/build-face.sh
bash tools/vision/build-crop.sh
```

The binaries land in `tools/bin/` and are ignored by git.

## 13. Check

```bash
npx tsx tools/doctor.ts
```

It checks everything and tells you what is missing, with the command for each piece. large-v3 is only a warning there: not having it is fine when small is there.

## 14. MG-Studio

MG-Studio is the editor's local interface in your browser (from raw video to the finished MP4). Install its dependencies once, then start it:

```bash
npm run ui:install   # once, and after each repository update
npm run ui           # every time
```

Open http://127.0.0.1:3000. The server only answers this computer. While it runs, the terminal is busy; stop it with `Ctrl+C`. More in [ui/README.md](../ui/README.md). Editing a reel in words from MG-Studio goes through Claude Code, so do the next step too.

## 15. Claude Code and sign-in

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Or `brew install --cask claude-code` (Homebrew installs don't auto-update; run `brew upgrade claude-code`). Claude Code needs macOS 13 or newer, but Remotion needs 15. Open a new terminal, go to the project folder and run:

```bash
claude
```

The first time, Claude Code asks you to sign in: a browser opens, sign in with your Claude account (Pro or Max plan) or Claude Console and come back to the terminal. To switch accounts later, type `/login` inside Claude Code. Then accept the folder trust dialog.

## 16. Screen permissions

The screen recorder and window capture need **Screen Recording** permission for your terminal (System Settings → Privacy & Security). macOS asks the first time.

## 17. The sandbox

On macOS the project runs every Bash command inside Claude Code's sandbox (configured in `.claude/settings.json`). Chrome, the GPU and Apple Vision don't work inside it, so render, transcription, face and QA commands are listed in `excludedCommands` and must run alone in their Bash call. If something fails because of the sandbox, the agent tells you which restriction it hit; changing it is your decision.

## 18. Plugins and your first reel

Install the recommended plugins: [skills.md](skills.md). Inside Claude Code type `/start`: it asks your language and walks you through the setup.
