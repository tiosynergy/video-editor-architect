# Установка на Windows

[English](install-windows.md) · [Español](install-windows.es.md) · [macOS](install-macos.md)

Проверено 2026-12-09. Источники — в [research-sources.md](research-sources.md). Команды для **PowerShell**. После каждой установки открывайте **новый** терминал, чтобы обновился PATH.

## Перед началом

- **Windows 10 1809+ или Windows 11, x64.** Remotion рендерит только на Windows x64; Windows на ARM он не поддерживает.
- Около 2 ГБ свободного места под программы и модель речи small (ещё ~3,1 ГБ, если позже поставите large-v3), плюс место под ваши видео.
- `winget` входит в современную Windows (App Installer). Chocolatey и Scoop тоже подойдут; id пакетов winget указаны ниже.

## Порядок

1. [Git](#1-git-для-windows) и [Node.js 24](#2-nodejs-24): без них установщик не запустится.
2. [Проект](#3-проект): клонировать и `npm ci`.
3. [`npm run setup`](#4-быстрый-путь-npm-run-setup): ставит ffmpeg, whisper.cpp с моделью small и всё остальное. Шаги 5–11 делают то же самое вручную.
4. [Проверка](#12-проверка): `npx tsx tools/doctor.ts`.
5. [MG-Studio](#13-mg-studio): интерфейс в браузере.
6. [Claude Code и вход в аккаунт](#14-claude-code-и-вход-в-аккаунт), затем плагины и `/start`.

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

Проекту нужен Node 24 или новее. Когда линия LTS перейдёт на Node 26, `winget` поставит 26: требованию он соответствует, но этот шаблон на нём **не проверялся**. Чтобы остаться на 24, добавьте `--version` с номером 24.x или используйте менеджер версий, например fnm.

## 3. Проект

Откройте новый терминал (чтобы появились `git` и `node`) и выполните:

```powershell
git clone https://github.com/tiosynergy/video-editor-architect.git my-editor
cd my-editor
npm ci
```

`npm ci` ставит зависимости проекта и сам создаёт ссылки в `public/`.

## 4. Быстрый путь: `npm run setup`

В папке проекта:

```powershell
npm run setup          # показывает план: чего не хватает, команду для каждой части и сколько она скачивает
npm run setup -- --yes # устанавливает, шаг за шагом
```

Ставится только недостающее, в таком порядке: ffmpeg (`Gyan.FFmpeg`) и uv через `winget` (соглашения источника и пакетов он принимает сам); Python-окружение `.venv` с пакетами OCR и распознавания лица; шрифты OFL; whisper.cpp из официального zip релизов `ggml-org/whisper.cpp`, распакованный в `%USERPROFILE%\.cache\video-editor\whisper`, с переменными `EDITOR_WHISPER_CLI` и `EDITOR_VAD_CLI` для вашего пользователя (`setx`, без прав администратора); silero VAD; yt-dlp и Chrome через `winget`; Chromium для Playwright; и в конце модель whisper **small** (около 0,5 ГБ, понимает и русский, и украинский).

**large-v3** (около 3,1 ГБ, точнее small) в установку по умолчанию не входит. Её ставят отдельно:

```powershell
npx tsx tools/install.ts --solo modelo-whisper --si
```

Для комфортной работы с ней нужен процессор от 8 ядер (или видеокарта NVIDIA от 6 ГБ со сборкой whisper.cpp под CUDA), SSD и от 16 ГБ памяти; на 4 ядрах с HDD 3 минуты видео распознаются около 20 минут. Если large-v3 скачана, а в `creator.json` → `transcripcion.modelo_local` ничего не выбрано, инструменты берут её; иначе small. На слабом ПК можно распознавать в облаке (Grok или Groq, платно; см. `CLAUDE.md` → «Транскрипция»).

Каждый шаг проверяется сразу после установки, а в конце выводится «готово X из Y (пропущено Z)» и что делать дальше. `--solo uv,venv` ограничивает список отдельными частями. Права администратора установщик сам не запрашивает и ключей не касается. Node только упоминается (именно он запускает установщик). Когда всё закончится, **откройте новый терминал**, чтобы подхватились PATH и новые переменные, и переходите к [проверке](#12-проверка). Помните: на обычной Windows у Claude Code нет песочницы, поэтому прочитайте план, прежде чем отвечать «да».

Шаги 5–11 ниже делают то же самое вручную; если `npm run setup` прошёл, их можно пропустить.

## 5. ffmpeg и ffprobe

```powershell
winget install --id Gyan.FFmpeg -e
ffmpeg -version
ffprobe -version
```

Сборки gyan.dev содержат `ffmpeg`, `ffprobe` и `ffplay` (GPLv3). Облегчённая сборка: `Gyan.FFmpeg.Essentials`. Chocolatey: `choco install ffmpeg`.

## 6. whisper.cpp

Пакета winget нет. Скачайте официальную сборку для Windows из релизов `ggml-org/whisper.cpp` на GitHub:

- Начиная с `v1.9.3`, у релизов с тегом (например `v1.9.5`) нет приложенных файлов. Zip для Windows лежат в релизах сборок с именами `b<номер>`.
- Процессор: `whisper-bin-x64.zip`.
- Видеокарта NVIDIA: `whisper-bin-win-cuda-12.4.0-x64.zip` (или 11.8.0 для старых драйверов). Эти имена меняются между сборками; в старых они назывались `whisper-cublas-12.4.0-bin-x64.zip`.

Распакуйте в папку, например `C:\Tools\whisper`. В папке `Release\` лежат **`whisper-cli.exe`** и **`whisper-vad-speech-segments.exe`**, плюс нужные им файлы `ggml*.dll`. Держите их вместе и добавьте эту папку в PATH или укажите пути инструментам:

```powershell
setx EDITOR_WHISPER_CLI "C:\Tools\whisper\Release\whisper-cli.exe"
setx EDITOR_VAD_CLI "C:\Tools\whisper\Release\whisper-vad-speech-segments.exe"
```

Лицензия whisper.cpp — MIT.

## 7. Модели речи

Инструменты ищут модели в одной папке: `%USERPROFILE%\.cache\video-editor\models` (другую задаёт переменная `EDITOR_MODELOS`). Официальные файлы на Hugging Face:

- **small** (около 0,5 ГБ, многоязычная: русский, украинский, испанский, английский и другие), модель по умолчанию: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
- **Silero VAD v5.1.2** (меньше 1 МБ, обязательна): https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
- Дополнительно **large-v3** (около 3,1 ГБ, точнее, но тяжёлая; требования к ПК — в [шаге 4](#4-быстрый-путь-npm-run-setup)): https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin

```powershell
mkdir "$HOME\.cache\video-editor\models"
cd "$HOME\.cache\video-editor\models"
curl.exe -L -O https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
curl.exe -L -O https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

Используйте `curl.exe`, а не `curl` (в PowerShell `curl` может быть псевдонимом `Invoke-WebRequest`). Если модели лежат в другой папке, задайте её: `setx EDITOR_MODELOS "D:\models"`. Переменная `EDITOR_WHISPER_MODELO` указывает на один конкретный файл модели и **главнее** выбора между small и large-v3, поэтому задавайте её, только если хотите всегда использовать именно этот файл.

Какую модель брать, можно закрепить в `creator.json` → `"transcripcion": {"modelo_local": "small"}` (или `"large-v3"`). Язык речи в роликах задаётся в `creator.json` → `idioma_voz` (`ru`, `uk`, `es`, `en` или `auto`).

## 8. uv и Python 3.12

```powershell
winget install --id astral-sh.uv -e
uv python install 3.12
```

Другой установщик: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`.

В проекте создайте окружение командой `uv venv .venv --python 3.12` и установите закреплённые пакеты: `uv pip install --python .venv\Scripts\python.exe -r tools/py/requirements.txt` (`doctor.ts` печатает ту же строку). На Windows движок Python единственный (`EDITOR_VISION=python` подразумевается).

## 9. Распознавание текста и лица без Apple Vision

На macOS проект использует Apple Vision (Swift) для OCR и отслеживания лица. На Windows нет ни Apple Vision, ни инструментов Swift для него, поэтому распознавание текста и лица идёт на **Python внутри `.venv` проекта**:

- **RapidOCR** для OCR (Apache-2.0). Рядом с ним нужен движок вывода: `rapidocr` плюс `onnxruntime`. Он читает только латиницу: текст на кириллице на экранах и в субтитрах не распознаётся, проверяйте его глазами.
- **MediaPipe** для распознавания лица (Apache 2.0). У версии 1.1.0 есть колёса `win_amd64`.

Оба ставятся из `tools/py/requirements.txt` в шаге 8. Результаты могут немного отличаться от Apple Vision; если какой-то этап на Windows пока недоступен, об этом скажут `doctor.ts` и агент.

## 10. yt-dlp

Нужен только для скачивания рилсов (ваших или авторов-образцов, которых вы назовёте).

```powershell
winget install --id yt-dlp.yt-dlp -e
```

## 11. Chrome, Playwright и шрифты

- Remotion при первом рендере скачивает свой Chrome Headless Shell (Windows x64). Чтобы скачать заранее: `npx remotion browser ensure`.
- Запись демо экрана использует Google Chrome и Chromium от Playwright:

```powershell
winget install --id Google.Chrome -e
npx playwright install chromium
```

Playwright хранит браузеры в `%USERPROFILE%\AppData\Local\ms-playwright`. Шрифты OFL для субтитров (с кириллицей) скачивает `npx tsx tools/install.ts --solo fuentes --si`.

## 12. Проверка

```powershell
npx tsx tools/doctor.ts
```

Он проверит всё и скажет, чего не хватает, с командой для каждой части. Модель large-v3 в нём только предупреждение: её отсутствие не ошибка, если есть small.

## 13. MG-Studio

MG-Studio — локальный интерфейс редактора в браузере (от исходника до готового MP4). Один раз установите его зависимости, потом запускайте:

```powershell
npm run ui:install   # один раз и после каждого обновления репозитория
npm run ui           # каждый раз
```

Откройте http://127.0.0.1:3000. Сервер отвечает только этому компьютеру. Пока он работает, терминал занят; остановить — `Ctrl+C`. Подробнее: [ui/README.md](../ui/README.md). Правка рилса словами из MG-Studio идёт через Claude Code, поэтому выполните и следующий шаг.

## 14. Claude Code и вход в аккаунт

```powershell
irm https://claude.ai/install.ps1 | iex
```

Или `winget install Anthropic.ClaudeCode` (установки через winget не обновляются сами: `winget upgrade Anthropic.ClaudeCode`). Права администратора не нужны. Откройте новый терминал, перейдите в папку проекта и запустите:

```powershell
claude
```

При первом запуске Claude Code попросит войти: откроется браузер, войдите в свой аккаунт Claude (подписка Pro или Max) или Claude Console и вернитесь в терминал. Сменить аккаунт позже можно командой `/login` внутри Claude Code. Затем подтвердите доверие к папке.

## 15. Плагины и первый рилс

Установите рекомендуемые плагины: [skills.md](skills.md). Примечание: у HyperFrames и BRAG нет официального заявления о поддержке Windows (не проверено), а установщик Motion Architect работает только на macOS и Linux.

Внутри Claude Code напишите `/start`: он спросит язык и проведёт через настройку. Чтобы инструменты и Claude говорили с вами по-русски, в `creator.json` должно быть `"idioma": "ru"` (`/start` запишет это сам).

## Чем отличается от macOS

- На обычной Windows нет песочницы (используйте WSL2, если она нужна).
- Нет Apple Vision: OCR и лицо работают через RapidOCR и MediaPipe на Python.
- whisper.cpp ставится из zip релизов (на macOS — через Homebrew).
- Нативная запись окна (`tools/recorder/window.ts`) опирается на захват экрана macOS; на Windows записывайте демо веб-рекордером (Chrome + Playwright). Работает ли `window.ts` на Windows, не проверено.
- В путях используется `\`; инструменты это учитывают, но пути с пробелами пишите в кавычках.
