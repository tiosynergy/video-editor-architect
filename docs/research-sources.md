# Источники исследования

Всё проверено 2026-10-11. Одна строка на источник: что в нём сказано.

Ни одна из просмотренных страниц не пыталась давать агенту инструкции; игнорировать было нечего.

## Remotion

- https://registry.npmjs.org/remotion/latest — стабильная версия 4.0.534; лицензия "SEE LICENSE IN LICENSE.md".
- https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md — бесплатно для частных лиц, компаний до 3 сотрудников, некоммерческих организаций и ознакомления; остальным нужна Company License. "Copyright © 2026 Remotion".
- https://www.remotion.dev/docs/license/pricing — Company License для команд от 4 человек; Creators 25 USD в месяц за место; Automators 0.01 USD за рендер, минимум 100 USD в месяц; Enterprise от 500 USD в месяц.
- https://www.remotion.pro/license — те же цены (Creators, Automators, общий минимум 100 USD в месяц).
- https://www.remotion.dev/docs/license/faq — определяет «автоматизацию» (код, который вызывает `renderMedia()`, `npx remotion render`, `<Player>` и т.п.); при бесплатной лицензии за рендер не платят; компания из 1–3 человек может пользоваться бесплатной лицензией.
- https://www.remotion.dev/docs/license — оглавление лицензии и условий (без своих подробностей); в подвале "Remotion AG".
- https://www.remotion.dev/docs/ — требования: Node 16+ или Bun 1.0.3; macOS 15 (Sequoia) или новее; Linux с glibc 2.35+; Alpine и NixOS не поддерживаются.
- https://www.remotion.dev/docs/miscellaneous/chrome-headless-shell — Remotion сам ставит Chrome Headless Shell в `node_modules/.remotion/chrome-headless-shell/[platform]/`; платформы macOS x64/arm64, Windows x64, Linux x64/arm64; `npx remotion browser ensure`.
- https://www.remotion.dev/docs/cli/ffmpeg — встроенный FFmpeg, линейка 7.1, только кодеки H.264, H.265, VP8, VP9, ProRes; `npx remotion ffmpeg`.
- https://www.remotion.dev/docs/4-0-migration (через веб-поиск) — FFmpeg встроен в `@remotion/renderer` (там написано: линейка 6.0); платформы: Windows (только x64), macOS, Linux.
- https://www.remotion.dev/docs/ai/skills — официальные навыки: `npx skills add remotion-dev/skills` или `bun create video`; список из 12 навыков и что покрывает каждый.
- https://www.remotion.dev/docs/ai/claude-code — также `npx remotion skills add` внутри проекта.
- https://github.com/remotion-dev/skills и https://api.github.com/repos/remotion-dev/skills — публичный репозиторий "Agent Skills"; GitHub не показывает лицензию; без `.claude-plugin`; последний коммит 32b241b97f4e0e4ab61fe9a41b05e6e64503f8c5 (2026-10-07).
- https://raw.githubusercontent.com/remotion-dev/remotion/main/packages/skills/README.md — установка через `npx skills add remotion-dev/skills`; лицензия не упоминается.
- Локально: `~/.claude/skills/remotion-*/SKILL.md` (версия 4.0.533) и `~/.agents/.skill-lock.json` (источник `remotion-dev/skills`).
- Не найдены (404): https://www.remotion.dev/docs/linux-dependencies, https://www.remotion.dev/docs/ffmpeg, https://www.remotion.dev/docs/system-requirements, https://www.remotion.dev/docs/license-faq.

## Claude Code

- https://code.claude.com/docs/en/sandboxing — "The sandbox runs on macOS, Linux, and WSL2. On native Windows, Claude Code runs commands unsandboxed."; WSL1 не подходит; на Linux/WSL2 используются bubblewrap и socat.
- https://code.claude.com/docs/en/settings — `extraKnownMarketplaces` действует, только когда вы доверяете папке; `deny` и `ask` действуют сразу.
- https://code.claude.com/docs/en/settings-reference.md — формат `enabledPlugins` (`plugin@marketplace`: boolean) и `extraKnownMarketplaces` (`source` + `autoUpdate`); типы источников `github`, `git`, `url`, `file`, `directory`, `settings`; внешний плагин, включённый в проекте, сам не устанавливается.
- https://code.claude.com/docs/en/plugins/marketplace-reference.md — источники плагинов `github`, `url` и `git-subdir` принимают `ref` и `sha` (40 символов); источники маркетплейсов `github`/`git` принимают `ref`, но не `sha`; зарезервированные имена вроде `claude-plugins-official`.
- https://code.claude.com/docs/en/plugins/org.md — "Require plugins per repository": каждый выполняет `claude plugin install <name>@<marketplace> --scope project`; `claude-plugins-official` не нужна запись в `extraKnownMarketplaces`.
- https://code.claude.com/docs/en/plugin-marketplaces — как создать и проверить маркетплейс; `claude plugin validate`.
- https://code.claude.com/docs/en/setup.md — требования: macOS 13+, Windows 10 1809+; установщики `install.sh`, `install.ps1`, Homebrew `claude-code`, WinGet `Anthropic.ClaudeCode`; для инструмента Bash рекомендуется Git для Windows; таблица: песочница не поддерживается в Windows без WSL и в WSL1, поддерживается в WSL2.

## BRAG и HyperFrames

- Локально: `~/.claude/plugins/marketplaces/brag` (README, `skills/brag/SKILL.md`, `skills/brag-slim/SKILL.md`, `.claude-plugin/*.json`) — плагин `brag` 0.4.0, MIT, автор Shunit Haviv Hakimi; требования Node 22+, FFmpeg, CLI HyperFrames; `/brag-slim` берёт управление на Opus 5.5; примечание о симлинках в Windows.
- https://api.github.com/repos/latent-spaces/brag/commits/main — последний коммит 8531ccb9f471ef5099abf930079e47b55c55bb21 (2026-10-09).
- https://raw.githubusercontent.com/latent-spaces/brag/main/LICENSE — MIT, Copyright (c) 2026 Shunit Haviv Hakimi.
- https://hyperframes.heygen.com/ — "The video editor built for agents"; `npx skills add heygen-com/hyperframes`; настольные приложения для macOS и Linux.
- https://api.github.com/repos/heygen-com/hyperframes — Apache-2.0; "Write HTML. Render video. Built for agents."
- https://raw.githubusercontent.com/heygen-com/hyperframes/main/README.md — детерминированный HTML/CSS/медиа в MP4; Chrome без окна + FFmpeg; требования Node.js 22+ и FFmpeg; без платы за рендер; ставится как плагин Claude Code.
- https://raw.githubusercontent.com/heygen-com/hyperframes/main/.claude-plugin/marketplace.json и `plugin.json` — маркетплейс `hyperframes`, плагины `hyperframes` (рекомендуемый) и `core-skills` (устаревший); версия 0.8.149.
- https://api.github.com/repos/heygen-com/hyperframes/contents/skills — список навыков (в том числе `embedded-captions`, `talking-head-recut`, `motion-graphics`, `remotion-to-hyperframes`).
- https://registry.npmjs.org/hyperframes/latest — 0.8.149, Apache-2.0, Node >= 22.
- https://api.github.com/repos/heygen-com/hyperframes/commits/main — e1925d4317fcd13c0e5799cd4767a3e2dd4c9238 (2026-10-11).
- https://autoae.online/blog/hyperframes-topic2video-windows-setup (через веб-поиск, сторонний) — руководство по HyperFrames в Windows; там сказано, что без сессии HeyGen озвучка идёт через Kokoro. Неофициально: не проверено.

## UI UX Pro Max

- Локально: `~/.claude/plugins/marketplaces/ui-ux-pro-max-skill` (README, `.claude-plugin/*.json`, `.claude/skills/*`) — версия 2.13.0, MIT, Copyright 2024 Next Level Builder; установка через маркетплейс или `uipro init --ai claude`; для его поиска нужен Python 3; есть поднавыки.
- https://api.github.com/repos/nextlevelbuilder/ui-ux-pro-max-skill/commits/main — 67803eac81607188194aea9842a723b89326d90d (2026-10-10).
- https://raw.githubusercontent.com/nextlevelbuilder/ui-ux-pro-max-skill/main/.claude-plugin/plugin.json — имя `ui-ux-pro-max`, MIT, `skills: ./.claude/skills/`.

## Emil Kowalski

- Локально: `~/.claude/skills/{emil-design-eng,animate,improve-animations,review-animations,animation-vocabulary}` — без заголовка с лицензией; ссылаются на emilkowal.ski и animations.dev.
- Локально: `~/.agents/.skill-lock.json` — все пять из `emilkowalski/skills`.
- https://api.github.com/repos/emilkowalski/skills — лицензия MIT; "Skills for Designers and Engineers."
- https://raw.githubusercontent.com/emilkowalski/skills/main/LICENSE — MIT, Copyright (c) 2026 Emil Kowalski.
- https://raw.githubusercontent.com/emilkowalski/skills/main/README.md — 15 навыков; установка `npx skills@latest add emilkowalski/skills`; без маркетплейса плагинов.
- https://api.github.com/repos/emilkowalski/skills/contents/ — без `.claude-plugin`.

## Motion Architect

- Локально: `~/.claude/plugins/cache/motion-architect/motion-architect/0.2.0` (`.claude-plugin/marketplace.json`, `plugin.json`, `LICENSE`, `README.en.md`, `install.sh`) — MIT, заявленный репозиторий `https://github.com/Hainrixz/motion-architect`; установщик только для macOS/Linux; Node 18+, ffmpeg, yt-dlp, Python 3.
- `git -C "<локальная папка маркетплейса>" rev-parse HEAD` — a810275f4fc379ce35eb7ebb3b3ef1c51681e572 (локальная копия; сравнить с GitHub не удалось).
- https://github.com/Hainrixz/motion-architect и https://api.github.com/repos/Hainrixz/motion-architect — 404 без авторизации (приватный или не опубликован).

## Другие плагины

- Локально: `~/.claude/plugins/marketplaces/claude-plugins-official/plugins/{frontend-design,skill-creator}` — автор Anthropic, лицензия Apache-2.0.
- https://api.github.com/repos/anthropics/claude-plugins-official — публичный, Apache-2.0; последний коммит f359d43b406057f1a8cdbc4ea93b827642c162e6 (2026-10-11).
- Локально: `~/.claude/plugins/marketplaces/claude-video` — плагин `watch` 0.2.0, MIT, Bradley Bonanno; использует yt-dlp, ffmpeg и API Whisper, если нет субтитров.
- https://api.github.com/repos/bradautomates/claude-video — публичный, MIT; последний коммит 03ceb42f7fa2c4439aca01752118044baabffb8f (2026-09-25).

## Зависимости (macOS и Windows)

- https://api.github.com/repos/ggml-org/whisper.cpp/releases — `v1.9.5` (2026-10-06) без файлов; zip-архивы для Windows лежат в `b5454` и раньше (`whisper-bin-x64.zip`, `whisper-bin-win-cuda-12.4.0-x64.zip` и т.д.); `v1.9.2` был последним релизом с тегом, в котором были файлы.
- https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip — скачан и просмотрен: `Release/whisper-cli.exe` и `Release/whisper-vad-speech-segments.exe` на месте.
- https://api.github.com/repos/ggml-org/whisper.cpp — лицензия MIT.
- https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/models/README.md — модели на https://huggingface.co/ggerganov/whisper.cpp; скрипт `download-ggml-model.sh`.
- https://huggingface.co/ggerganov/whisper.cpp/tree/main — `ggml-large-v3.bin` (3.1 ГБ) и `ggml-large-v3-turbo.bin` (1.62 ГБ).
- https://huggingface.co/ggml-org/whisper-vad — VAD-модели в ggml, MIT; файлы `ggml-silero-v5.1.2.bin` и `ggml-silero-v6.2.0.bin`.
- HEAD к четырём ссылкам `resolve/main/...` на Hugging Face — отвечают 302 с размерами 3 095 033 483, 1 624 555 275 и 885 098 байт (обе модели Silero одного размера).
- https://formulae.brew.sh/api/formula/whisper.cpp.json — формула `whisper.cpp` 1.9.5 (старое имя `whisper-cpp`), MIT.
- https://formulae.brew.sh/api/formula/{node@24,ffmpeg,uv,yt-dlp,git}.json — node@24 24.21.0 (keg-only), ffmpeg 9.0.2, uv 0.13.0, yt-dlp 2026.8.19, git 2.56.0; cask `google-chrome`.
- https://nodejs.org/dist/index.json — Node 24.21.0 — это LTS "Krypton"; Node 26.11.1 ещё не LTS.
- https://api.github.com/repos/microsoft/winget-pkgs/contents/manifests/... — есть `Git.Git`, `OpenJS.NodeJS.LTS` (до 24.20.0), `Gyan.FFmpeg` и `Gyan.FFmpeg.Essentials`, `astral-sh.uv`, `yt-dlp.yt-dlp`, `Google.Chrome`, `Anthropic.ClaudeCode`; пакета whisper.cpp нет.
- https://docs.astral.sh/uv/getting-started/installation/ — `curl -LsSf https://astral.sh/uv/install.sh | sh`, `brew install uv`, `irm https://astral.sh/uv/install.ps1 | iex`, `winget install --id=astral-sh.uv -e`.
- https://docs.astral.sh/uv/guides/install-python/ — `uv python install 3.12`.
- https://www.gyan.dev/ffmpeg/builds/ — сборки содержат ffmpeg, ffprobe и ffplay; GPLv3; Chocolatey `ffmpeg`.
- https://github.com/yt-dlp/yt-dlp/wiki/Installation — `winget install --source winget --id yt-dlp.yt-dlp`, `choco install yt-dlp`, `scoop install yt-dlp`, `brew install yt-dlp`.
- https://playwright.dev/docs/browsers — браузеры ставятся по имени (`npx playwright install chromium`); в Windows они хранятся в `%USERPROFILE%\AppData\Local\ms-playwright`.
- https://pypi.org/pypi/mediapipe/json — 1.1.0, Apache 2.0, колёса `win_amd64`, `win_arm64`, macOS arm64 и Linux.
- https://pypi.org/pypi/rapidocr/json — 3.10.0, Apache-2.0, Python >=3.8,<4.
- https://rapidai.github.io/RapidOCRDocs/main/install_usage/rapidocr/install/ — `pip install rapidocr onnxruntime`; начиная с 2.0.6 onnxruntime в комплект не входит.
