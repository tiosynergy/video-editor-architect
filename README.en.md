<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: reduce)" srcset="assets/hero-dark-en-static.svg">
    <source media="(prefers-color-scheme: light) and (prefers-reduced-motion: reduce)" srcset="assets/hero-light-en-static.svg">
    <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark-en.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/hero-light-en.svg">
    <img alt="Video Editor Architect: you train your editing style and Claude edits your reels with it" src="assets/hero-dark-en.svg" width="100%">
  </picture>
</p>

<p align="center">
  <a href="#quick-start"><img src="https://img.shields.io/badge/Claude_Code-Agent-D97757?style=for-the-badge&logo=claude&logoColor=white&labelColor=0B0F14" alt="Claude Code agent"></a>
  <a href="https://www.remotion.dev"><img src="https://img.shields.io/badge/Remotion-4-8AA4C8?style=for-the-badge&labelColor=0B0F14" alt="Remotion 4"></a>
  <a href="#requirements"><img src="https://img.shields.io/badge/macOS_·_Windows-E6EDF3?style=for-the-badge&labelColor=0B0F14" alt="macOS and Windows"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge&labelColor=0B0F14" alt="MIT license"></a>
  <a href="README.es.md"><img src="https://img.shields.io/badge/Idioma-Espa%C3%B1ol-0B0F14?style=for-the-badge" alt="Español"></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/Lang-English-FF6B4A?style=for-the-badge&labelColor=0B0F14" alt="English"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/%D0%AF%D0%B7%D1%8B%D0%BA-%D0%A0%D1%83%D1%81%D1%81%D0%BA%D0%B8%D0%B9-0B0F14?style=for-the-badge" alt="Русский"></a>
</p>

<p align="center"><b>Train your style. Claude edits your reels.</b></p>

<p align="center">
Video Editor Architect is a reel editor you run with Claude Code. You train <b>your</b> editing style (subtitles, keyword cards, pacing, cuts, sound) from your own reels or from creators you like. Then Claude edits your raw footage with it: it decides what goes on screen and when, deterministic scripts do the math and <a href="https://www.remotion.dev">Remotion</a> renders the MP4. If you post reels often and you're tired of explaining to every editor how you like them, it's for you.
</p>

<p align="center">
  <a href="#what-it-looks-like">What it looks like</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#requirements">Requirements</a> ·
  <a href="#how-your-style-is-stored">Your style</a> ·
  <a href="#skills">Skills</a> ·
  <a href="#keys-and-spending">Keys and spending</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#about">About</a>
</p>

---

## What it looks like

You type `/start` and the setup agent walks you through it, one question at a time. This is how it starts (trimmed):

```text
You       /start

Claude    ¿En qué idioma prefieres que trabajemos: español o inglés? /
          Which language do you prefer: Spanish or English?

You       English.

Claude    Checking your install with the doctor (read only).
          ✓ Node 24 · ✓ ffmpeg · ✓ whisper.cpp and its models · ✗ yt-dlp
          yt-dlp is missing; it downloads your reels for free. Run this
          and tell me when it's done:  brew install yt-dlp

You       Done.

Claude    The doctor is all green. What should I call you?
          ...

Claude    Where does your style come from?
          a) Your own published reels (free with yt-dlp or a folder of MP4s)
          b) Creators you name as reference
          c) Start with neutral-base and train later

You       a, my reels.

Claude    Got it. I'll fetch them from your profile with yt-dlp and measure
          subtitles, cards, pacing, framing and sound. You'll get a summary
          with every number and its n, then you hand me a raw video for
          the first reel.
```

If something costs money, Claude tells you how much and waits for your "yes" in that same turn.

## Quick start

**Before:** Node.js 24, Git and Claude Code signed in to your account. The [macOS](docs/install-macos.md) and [Windows](docs/install-windows.md) guides cover each one.

Clone the repo and go in:

```bash
git clone https://github.com/Hainrixz/video-editor-architect.git my-editor
cd my-editor
npm ci
npm run setup          # shows the plan: what is missing and how it gets installed
npm run setup -- --yes # with your yes, installs it
claude
```

Inside Claude Code, type `/start` (saying "start" also works).

`npm run setup` only installs what your system (macOS or Windows) is missing: ffmpeg, whisper.cpp with the small model (~0.5 GB), the VAD, uv and Python, yt-dlp, Chromium and the fonts. The more accurate large-v3 (~3.1 GB) is only installed on its own (`npx tsx tools/install.ts --solo modelo-whisper --si`) and wants a strong PC: 8+ cores, an SSD, 16 GB of RAM. It never uses `sudo` and never touches your keys; anything that needs your password is printed for you to run. Afterwards, `npx tsx tools/doctor.ts` confirms everything is there.

**MG-Studio** (the editor in your browser): `npm run ui:install` once, then `npm run ui` and open http://127.0.0.1:3000. The first time you run `claude` it asks you to sign in (a browser opens; `/login` switches accounts).

## What it does

### Train your style

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-style-en-static.svg">
  <img alt="Three reels are read and fill a style profile that goes from testing to approved" src="assets/banner-style-en.svg" width="100%">
</picture>

You pick where it comes from: your own published reels (`/learn-style`), creators you name (`/train-style`), or `neutral-base` to edit today and train later. The result is a profile in `style/styles/<id>/` that starts as `en-prueba` (testing) and becomes `aprobado` (approved) when you say so. Anything that could not be measured stays `N/A`, with a note on what is missing.

### Cuts without dead air

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-cuts-en-static.svg">
  <img alt="The repeat, the filler and the dead air are struck, the text is approved and the rest closes up" src="assets/banner-cuts-en.svg" width="100%">
</picture>

whisper.cpp transcribes your raw footage on your machine and Claude proposes the text without silences or repeated takes. You approve it before anything gets cut. If your style asks for it, the take is sped up without changing the pitch of your voice. The original is never touched.

### Subtitles and cards

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-subtitles-en-static.svg">
  <img alt="Word-by-word subtitle, keyword card and a prompt that types itself" src="assets/banner-subtitles-en.svg" width="100%">
</picture>

Two-to-three-word subtitles with your style's size and position, and keyword cards with what you say, word for word. When you say "ask Claude…", a prompt card types itself in so viewers can copy it.

### The director

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-director-en-static.svg">
  <img alt="Sticker, SFX, insert and demo tracks fill up; a meme is dropped because the profile says no memes" src="assets/banner-director-en.svg" width="100%">
</picture>

Claude decides what goes in and when: logos and stickers from your library, sound effects without repeats, your screenshots, and screen demos recorded with `/record-demo`. Its decisions go in `director-notes.json`, and your profile wins whenever it clashes with the draft.

### Render and review

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-render-en-static.svg">
  <img alt="Render to final-v1.mp4, loudness at −14 LUFS and validation of safe zone, timing and overlaps" src="assets/banner-render-en.svg" width="100%">
</picture>

Remotion renders at 1440×2560 (and 4K if your raw footage is 4K) at −14 LUFS / −1.5 dBTP. Before that, `validate.ts` checks the edit against fixed rules and reports "passes X of Y rules (Z N/A)"; after it, QA with contact sheets.

### Learns from your fixes

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-learn-en-static.svg">
  <img alt="An adjustment request creates edit-v3.json without touching v2 and is saved verbatim in the profile history" src="assets/banner-learn-en.svg" width="100%">
</picture>

`/adjust "<what to change>"` makes a new version (the previous one stays read-only). If it is a general preference, it goes to your profile in your own words, dated, so the next reel already starts with it.

## Requirements

| | macOS | Windows |
|---|---|---|
| Install guide | [docs/install-macos.md](docs/install-macos.md) | [docs/install-windows.md](docs/install-windows.md) |
| Node.js | 24 or newer | 24 or newer |
| Also needed | ffmpeg, whisper.cpp, Python with uv, Chrome | ffmpeg, whisper.cpp, Python with uv, Chrome |
| Claude Code | yes | yes |
| Face tracking and OCR | Apple Vision | Python (RapidOCR + MediaPipe in the uv `.venv`) |
| Claude Code sandbox | yes | no on native Windows (yes on WSL2) |

On native Windows the repo's rules still apply, but there is no sandbox enforcing them. If your whisper models live in another folder, the guides explain `EDITOR_WHISPER_MODELO`, `EDITOR_VAD_MODELO`, `EDITOR_VAD_CLI` and `EDITOR_MODELOS`.

## How your style is stored

Each style is a folder in `style/styles/<id>/`:

- `profile.md`: the rules in plain words, what never goes, reference numbers (each with its n and source) and the history of your corrections, word for word and dated.
- `profile.json`: the same values for the code, with a `motor` section (speed, air cuts, safe zone, subtitles, cards, stickers and sound).
- `learnings.md`: what worked and what didn't while training it.
- `sources.json`: the reels and profiles it was learned from.

The registry is `style/styles/styles.json` (shared) plus `style/styles/styles.local.json` (your styles). You can have several styles; if you don't name one when editing, Claude asks which. Your profile (`creator.json`) and your trained styles stay on your disk only: they are in `.gitignore` and never enter the repository. More in [style/styles/README.md](style/styles/README.md).

Folders and files have English names (`tools/`, `projects/`, `style/`, `library/`); script flags and JSON keys are still Spanish. Claude talks to you in English all the same.

## What this repo does NOT include

No videos, stickers, sound effects, memes, logos or font files. You add your own and record the license of each file in [library/LICENSES.md](library/LICENSES.md). The OFL fonts are downloaded from Google Fonts by a script. It doesn't ship anyone's style either: yours comes from your reels or from the creators you name.

## Skills

| Command | What it does |
|---|---|
| `/start` | Guided setup and first reel |
| `/edit` (or "edit this video") | Edits a raw video end to end with a style |
| `/adjust` | Applies your corrections to an edited reel as a new version |
| `/learn-style` | Learns your style from your own published reels |
| `/train-style` | Trains a new style from creators you name |
| `/sfx` | Manages your sound-effects library |
| `/stickers` | Brand logos and your own PNG stickers |
| `/record-demo` | Records a web screen demo to use as an insert |

## Terminal commands

Every tool can be run with English commands through one entry point (the Spanish script flags still work):

```bash
npx tsx tools/reel.ts --help                      # list of commands
npx tsx tools/reel.ts edit raw.mp4                # = tools/edit.ts
npx tsx tools/reel.ts edit --slug s --approve-text
npx tsx tools/reel.ts transcribe s --language uk
npx tsx tools/reel.ts render s --version 2 --draft
npm run reel -- validate projects/s/edit-v1.json
```

Flags are in English too: `--yes`, `--yes-spend=<amount>`, `--approve-text`, `--draft`, `--final`, `--output`, `--language`, `--speed`. The full table is in `tools/lib/commands.ts`. Project folders and files (`projects/`, `edit-vN.json`) keep their names.

## Design and video skills

None of them ship with the repo: each one installs separately, under its own license. [docs/skills.md](docs/skills.md) says what each is for and how to install it:

- **Remotion's official skills**, for captions, animation and rendering.
- **UI UX Pro Max**, for palettes and type for subtitles, cards and titles.
- **Emil Kowalski's skills**, so animations feel right (curves, timing).
- **BRAG**, for a project's launch video.
- **Motion Architect**, for full motion graphics with a storyboard.

They are listed in `.claude/settings.json` but don't install themselves: trust the folder and run `claude plugin install <name>@video-editor-architect --scope project` for each one you want.

## Keys and spending

> [!WARNING]
> **Claude never reads, prints or asks for your keys.** They go in `~/.config/claude-editor/.env`, written by you. `npx tsx tools/doctor.ts` only says whether each one is present.

Transcribing, cutting and rendering cost nothing beyond your Claude plan: they run on your machine. The optional paid parts (Apify to fetch reels with their metrics, Gemini for content analysis) need your yes in the same turn, with the cost stated first, and the scripts refuse to run without `--si-gasto=<amount>`.

## Remotion license

> [!NOTE]
> Remotion is free for individuals, non-profits, evaluation and companies of up to 3 people. Companies with 4 or more need a Remotion Company License. Because `render.ts` calls `renderMedia()`, automated rendering may count as "automation" under their terms: check with Remotion if that applies to you. Details in [docs/remotion.md](docs/remotion.md).

## FAQ

**Do I need to know how to code?**
No. `/start` guides you and explains each step. The technical part is installing Claude Code and pasting a few commands.

**Do my videos leave my computer?**
Transcription (whisper.cpp) and rendering (Remotion) run on your machine. What Claude reads to direct the edit, like the transcript and the contact sheets, goes through your Claude Code session.

**Does it work on Windows?**
Yes. Face tracking and OCR run with Python instead of Apple Vision, and native Windows has no sandbox (WSL2 does). The [Windows guide](docs/install-windows.md) covers the differences.

**Can I have more than one style?**
Yes. Each one lives in its own folder and is registered in `styles.local.json`. When editing, Claude asks which one to use if you don't name it.

**Does it post for me?**
No. It hands you the final MP4 (`output/final-vN.mp4`) and you decide where it goes.

**What if I don't like something in the reel?**
Ask with `/adjust`. You get a new version and the previous one stays as it was.

## Contributing

Issues and PRs in English or Spanish. If you touch the engine, run `npx vitest run` and `npx tsc --noEmit` before opening the PR. Never commit videos, keys or data from your reels.

## About

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-series-en-static.svg">
  <img alt="The Architect series: Jarvis Architect, Motion Architect and Video Editor Architect" src="assets/banner-series-en.svg" width="100%">
</picture>

Video Editor Architect is part of the Architect series by [tododeia](https://tododeia.com), alongside [Jarvis Architect](https://github.com/Hainrixz/jarvis-architect) and [Motion Architect](https://github.com/Hainrixz/motion-architect). Made by Enrique Rocha ([@soyenriquerocha](https://www.instagram.com/soyenriquerocha)).

It grew out of his own reel editor: the engine is the same one he edits his reels with, minus his data.

## License

[MIT](LICENSE). Use it, change it, share it.

---

<p align="center">
  Made by <a href="https://tododeia.com">tododeia.com</a> · <a href="https://www.instagram.com/soyenriquerocha">@soyenriquerocha</a>
</p>

<p align="center">
  <a href="https://star-history.com/#Hainrixz/video-editor-architect&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Hainrixz/video-editor-architect&type=Date&theme=dark">
      <img alt="Video Editor Architect star history" src="https://api.star-history.com/svg?repos=Hainrixz/video-editor-architect&type=Date" width="600">
    </picture>
  </a>
</p>
