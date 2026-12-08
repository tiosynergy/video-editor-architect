# Установка на Windows

[English](install-windows.md) · [Español](install-windows.es.md) · [macOS](install-macos.md)

Проверено 2026-10-11. Источники — в [research-sources.md](research-sources.md). Команды для **PowerShell**. После каждой установки открывайте **новый** терминал, чтобы обновился PATH.

## Перед началом

- **Windows 10 1809+ или Windows 11, x64.** Remotion рендерит только на Windows x64; Windows на ARM он не поддерживает.
- Около 5 ГБ свободного места под модели речи, плюс место под ваши видео.
- `winget` входит в современную Windows (App Installer). Chocolatey и Scoop тоже подойдут; id пакетов winget указаны ниже.

В конце запустите в проекте `npx tsx tools/doctor.ts`. Он проверит всё и скажет, чего не хватает.

## Быстрый путь: `npm run setup`

После шагов 1 и 2 (Git и Node 24) склонируйте проект и выполните в нём `npm ci`. Остальное ставит одна команда:

```powershell
npm run setup          # показывает план: чего не хватает, команду для каждой части и сколько она скачивает
npm run setup -- --yes # устанавливает, шаг за шагом
```

Ставится только недостающее: ffmpeg (`Gyan.FFmpeg`), uv, yt-dlp и Chrome через `winget` (соглашения источника и пакетов он принимает сам); whisper.cpp из официального zip релизов `ggml-org/whisper.cpp`, распакованный в `%USERPROFILE%\.cache\video-editor\whisper`, с переменными `EDITOR_WHISPER_CLI` и `EDITOR_VAD_CLI` для вашего пользователя (`setx`, без прав администратора); Python-окружение `.venv` с пакетами OCR и распознавания лица; модель whisper small (**около 0,5 ГБ**, понимает и русский, и украинский) и silero VAD; более точная large-v3 (**около 3,1 ГБ**) ставится только отдельно, командой `npx tsx tools/install.ts --solo modelo-whisper --si` (для комфортной работы с ней нужен процессор от 8 ядер или видеокарта NVIDIA от 6 ГБ, SSD и 16 ГБ памяти); Chromium для Playwright; шрифты OFL. Каждый шаг проверяется сразу после установки, а в конце выводится «listo X de Y (Z omitidos)». `--solo uv,venv` ограничивает список отдельными частями.

Права администратора он сам не запрашивает и ключей не касается. Node только упоминается (именно он запускает установщик). Когда всё закончится, **откройте новый терминал** (и перезапустите Claude Code), чтобы подхватились PATH и новые переменные, затем запустите `npx tsx tools/doctor.ts`. Помните: на обычной Windows у Claude Code нет песочницы, поэтому прочитайте план, прежде чем отвечать «да».

Ручные шаги ниже делают то же самое по одному.

## Два способа запуска

**A. Обычная Windows (проще всего).** Всё, что описано ниже. Важно: **песочница Claude Code на обычной Windows не работает.** В документации Claude Code сказано прямо: на Windows без WSL команды выполняются без песочницы. Правила проекта всё равно действуют (никаких ключей, никаких расходов без вашего «да», оригиналы не трогаем), но на уровне системы их ничто не обеспечивает. Сохраняйте разрешения `deny` и `ask` в `.claude/settings.json` и читайте, что предлагает агент, прежде чем соглашаться.

**B. WSL2 (рекомендуется, если нужна песочница).** Песочница работает на macOS, Linux и WSL2 (не WSL1). Внутри WSL2 следуйте шагам для Linux: установите Claude Code командой `curl -fsSL https://claude.ai/install.sh | bash`; песочнице нужны `bubblewrap` и `socat`, Remotion нужен glibc 2.35+ и его Linux-пакеты, а у whisper.cpp в релизах есть сборки для Ubuntu x64. Держите проект внутри файловой системы Linux (например `~/my-editor`), а не в `/mnt/c`. Полного руководства по WSL2 **пока нет**; эта страница про обычную Windows.

## 1. Git для Windows

```powershell
winget install --id Git.Git -e
```

Claude Code использует Git Bash для своего инструмента Bash; без Git для Windows он переключается на PowerShell. Папка `public/` проекта использует **символические ссылки**: перед клонированием включите **режим разработчика** Windows (Параметры → Система → Для разработчиков) и выполните:

```powershell
git config --global core.symlinks true
```

Если вы уже склонировали проект, склонируйте его заново после этого.

## 2. Node.js 24

```powershell
winget install --id OpenJS.NodeJS.LTS -e
node -v
```

На 2026-10-11 LTS-пакет winget был Node 24 (24.20.0). Проекту нужен 24 или новее. Когда линия LTS перейдёт на Node 26, `winget` поставит 26: требованию он соответствует, но этот шаблон на нём **не проверялся**. Чтобы остаться на 24, используйте `--version 24.20.0` (или более новый 24.x) или менеджер версий, например fnm.

## 3. ffmpeg и ffprobe

```powershell
winget install --id Gyan.FFmpeg.Essentials -e
ffmpeg -version
ffprobe -version
```

Сборки gyan.dev содержат `ffmpeg`, `ffprobe` и `ffplay` (GPLv3). Полная сборка: `Gyan.FFmpeg`. Chocolatey: `choco install ffmpeg`.

## 4. whisper.cpp

Пакета winget нет. Скачайте официальную сборку для Windows из релизов `ggml-org/whisper.cpp` на GitHub:

- Начиная с `v1.9.3`, у релизов с тегом (например `v1.9.5`) нет приложенных файлов. Zip для Windows лежат в релизах сборок с именами `b<номер>` (на 2026-10-11 самая новая — `b5454`).
- Процессор: `whisper-bin-x64.zip`.
- Видеокарта NVIDIA: `whisper-bin-win-cuda-12.4.0-x64.zip` (или 11.8.0 для старых драйверов). Эти имена меняются между сборками; в старых они назывались `whisper-cublas-12.4.0-bin-x64.zip`.

Распакуйте в папку, например `C:\Tools\whisper`. В папке `Release\` лежат **`whisper-cli.exe`** и **`whisper-vad-speech-segments.exe`** (оба проверены в `b5454`), плюс нужные им файлы `ggml*.dll`. Держите их вместе и добавьте эту папку в PATH или укажите путь инструментам (см. шаг 5).

Лицензия whisper.cpp — MIT.

## 5. Модели речи

Официальные файлы на Hugging Face:

- large-v3 (около 3,1 ГБ, многоязычная: русский, украинский, испанский, английский и другие): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin
- Необязательно, быстрее — large-v3-turbo (около 1,6 ГБ): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin
- Silero VAD v5.1.2 (меньше 1 МБ): https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin

```powershell
mkdir $HOME\whisper-models
cd $HOME\whisper-models
curl.exe -L -O https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin
curl.exe -L -O https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

Используйте `curl.exe`, а не `curl` (в PowerShell `curl` может быть псевдонимом `Invoke-WebRequest`). Затем скажите инструментам, где что лежит: `doctor.ts` показывает путь или переменную, которую ожидает (на момент написания `EDITOR_WHISPER_MODELO`, `EDITOR_VAD_MODELO` и `EDITOR_VAD_CLI`; или `EDITOR_MODELOS` для одной папки с обеими моделями, по умолчанию `~/.cache/video-editor/models`). Чтобы задать переменную для своего пользователя:

```powershell
setx EDITOR_WHISPER_MODELO "$HOME\whisper-models\ggml-large-v3.bin"
```

Язык речи в роликах задаётся в `creator.json` → `idioma_voz` (`ru`, `uk`, `es`, `en` или `auto`).

## 6. uv и Python 3.12

```powershell
winget install --id astral-sh.uv -e
uv python install 3.12
```

Другой установщик: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`.

В проекте создайте окружение командой `uv venv .venv --python 3.12` и установите закреплённые пакеты: `uv pip install --python .venv\Scripts\python.exe -r tools/py/requirements.txt` (`doctor.ts` печатает ту же строку). На Windows движок Python единственный (`EDITOR_VISION=python` подразумевается).

## 7. Распознавание текста и лица без Apple Vision

На macOS проект использует Apple Vision (Swift) для OCR и отслеживания лица. На Windows нет ни Apple Vision, ни инструментов Swift для него, поэтому распознавание текста и лица идёт на **Python внутри `.venv` проекта**:

- **RapidOCR** для OCR (Apache-2.0). Рядом с ним нужен движок вывода: `rapidocr` плюс `onnxruntime`. Он читает только латиницу: текст на кириллице на экранах и в субтитрах не распознаётся, проверяйте его глазами.
- **MediaPipe** для распознавания лица (Apache 2.0). У версии 1.1.0 есть колёса `win_amd64`.

Строку установки с закреплёнными версиями даёт `doctor.ts`. Результаты могут немного отличаться от Apple Vision; если какой-то этап на Windows пока недоступен, об этом скажут `doctor.ts` и агент.

## 8. yt-dlp

Нужен только для скачивания рилсов (ваших или авторов-образцов, которых вы назовёте).

```powershell
winget install --source winget --id yt-dlp.yt-dlp
```

## 9. Chrome и Playwright

- Remotion при первом рендере скачивает свой Chrome Headless Shell (Windows x64). Чтобы скачать заранее: `npx remotion browser ensure`.
- Запись демо экрана использует Google Chrome и Chromium от Playwright:

```powershell
winget install --id Google.Chrome -e
npx playwright install chromium
```

Playwright хранит браузеры в `%USERPROFILE%\AppData\Local\ms-playwright`.

## 10. Claude Code

```powershell
irm https://claude.ai/install.ps1 | iex
```

Или `winget install Anthropic.ClaudeCode` (установки через winget не обновляются сами: `winget upgrade Anthropic.ClaudeCode`). Права администратора не нужны.

## 11. Проект и плагины

```powershell
npm ci
npx tsx tools/doctor.ts
claude
```

Подтвердите доверие к папке, затем установите рекомендуемые плагины: [skills.md](skills.md). Примечание: у HyperFrames и BRAG нет официального заявления о поддержке Windows (не проверено), а установщик Motion Architect работает только на macOS и Linux.

Чтобы инструменты и Claude говорили с вами по-русски, в `creator.json` поставьте `"idioma": "ru"` (или запустите `/start` и выберите русский).

## Чем отличается от macOS

- На обычной Windows нет песочницы (используйте WSL2, если она нужна).
- Нет Apple Vision: OCR и лицо работают через RapidOCR и MediaPipe на Python.
- Нативная запись окна (`tools/recorder/window.ts`) опирается на захват экрана macOS; на Windows записывайте демо веб-рекордером (Chrome + Playwright). Работает ли `window.ts` на Windows, не проверено.
- В путях используется `\`; инструменты это учитывают, но пути с пробелами пишите в кавычках.
