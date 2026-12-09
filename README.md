<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: reduce)" srcset="assets/hero-dark-en-static.svg">
    <source media="(prefers-color-scheme: light) and (prefers-reduced-motion: reduce)" srcset="assets/hero-light-en-static.svg">
    <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark-en.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/hero-light-en.svg">
    <img alt="Video Editor Architect: вы обучаете свой стиль монтажа, а Claude монтирует им ваши рилсы" src="assets/hero-dark-en.svg" width="100%">
  </picture>
</p>

<p align="center">
  <a href="#быстрый-старт"><img src="https://img.shields.io/badge/Claude_Code-Agent-D97757?style=for-the-badge&logo=claude&logoColor=white&labelColor=0B0F14" alt="Агент Claude Code"></a>
  <a href="https://www.remotion.dev"><img src="https://img.shields.io/badge/Remotion-4-8AA4C8?style=for-the-badge&labelColor=0B0F14" alt="Remotion 4"></a>
  <a href="#требования"><img src="https://img.shields.io/badge/macOS_·_Windows-E6EDF3?style=for-the-badge&labelColor=0B0F14" alt="macOS и Windows"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge&labelColor=0B0F14" alt="Лицензия MIT"></a>
  <a href="README.es.md"><img src="https://img.shields.io/badge/Idioma-Espa%C3%B1ol-0B0F14?style=for-the-badge" alt="Español"></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/Lang-English-0B0F14?style=for-the-badge" alt="English"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/%D0%AF%D0%B7%D1%8B%D0%BA-%D0%A0%D1%83%D1%81%D1%81%D0%BA%D0%B8%D0%B9-FF6B4A?style=for-the-badge&labelColor=0B0F14" alt="Русский"></a>
</p>

<p align="center"><b>Обучите свой стиль. Claude смонтирует ваши рилсы.</b></p>

<p align="center">
Video Editor Architect — редактор рилсов, который вы запускаете через Claude Code. Вы обучаете <b>свой</b> стиль монтажа (субтитры, карточки с ключевыми словами, темп, склейки, звук) по своим рилсам или по авторам, которые вам нравятся. Потом Claude монтирует им ваши исходники: он решает, что и когда появляется на экране, детерминированные скрипты считают, а <a href="https://www.remotion.dev">Remotion</a> рендерит MP4. Если вы часто выкладываете рилсы и устали объяснять каждому монтажёру, как вам нравится, — это для вас.
</p>

<p align="center">
  <a href="#как-это-выглядит">Как это выглядит</a> ·
  <a href="#быстрый-старт">Быстрый старт</a> ·
  <a href="#что-он-делает">Что он делает</a> ·
  <a href="#требования">Требования</a> ·
  <a href="#как-хранится-ваш-стиль">Ваш стиль</a> ·
  <a href="#навыки">Навыки</a> ·
  <a href="#ключи-и-расходы">Ключи и расходы</a> ·
  <a href="#вопросы-и-ответы">Вопросы</a> ·
  <a href="#об-авторе">Об авторе</a>
</p>

---

## Как это выглядит

Вы пишете `/start` (или «начать»), и агент настройки ведёт вас по одному вопросу за раз. Начало выглядит так (сокращено):

```text
Вы        /start

Claude    На каком языке работаем: русский, español или English?

Вы        Русский.

Claude    Проверяю установку через doctor (только чтение).
          ✓ Node 24 · ✓ ffmpeg · ✓ whisper.cpp и его модели · ✗ yt-dlp
          Не хватает yt-dlp; он бесплатно скачивает ваши рилсы. Выполните
          и скажите, когда будет готово:  winget install --source winget --id yt-dlp.yt-dlp

Вы        Готово.

Claude    Doctor весь зелёный. Как к вам обращаться?
          ...

Claude    На каком языке вы говорите в роликах: русский, украинский,
          испанский, английский или определять автоматически?

Вы        Украинский.

Claude    Откуда берём стиль?
          а) Ваши опубликованные рилсы (бесплатно через yt-dlp или папку MP4)
          б) Авторы, которых вы назовёте образцом
          в) Начать с neutral-base и обучить позже

Вы        а, мои рилсы.

Claude    Понял. Скачаю их из вашего профиля через yt-dlp и измерю
          субтитры, карточки, темп, кадрирование и звук. Вы получите сводку,
          где у каждого числа есть n, а потом дадите мне исходник
          для первого рилса.
```

Если что-то стоит денег, Claude называет сумму и ждёт вашего «да» в том же сообщении.

## Быстрый старт

**Сначала:** Node.js 24, Git и Claude Code со входом в ваш аккаунт. Каждый пункт описан в руководствах для [macOS](docs/install-macos.md) и [Windows](docs/install-windows.ru.md).

Склонируйте репозиторий и зайдите в него:

```bash
git clone https://github.com/tiosynergy/video-editor-architect.git my-editor
cd my-editor
npm ci
npm run setup          # показывает план: чего не хватает и как это ставится
npm run setup -- --yes # с вашего «да» устанавливает
claude
```

Внутри Claude Code напишите `/start` (или просто «начать»).

`npm run setup` ставит только то, чего не хватает вашей системе (macOS или Windows): ffmpeg, whisper.cpp с моделью small (~0,5 ГБ), VAD, uv и Python, yt-dlp, Chromium и шрифты. Более точная large-v3 (~3,1 ГБ) ставится только отдельно (`npx tsx tools/install.ts --solo modelo-whisper --si`) и нужна мощному ПК: от 8 ядер, SSD, 16 ГБ памяти. Он никогда не использует `sudo` и не трогает ваши ключи; всё, что требует пароля, печатается, чтобы вы выполнили сами. После этого `npx tsx tools/doctor.ts` подтвердит, что всё на месте.

**MG-Studio** (интерфейс в браузере): `npm run ui:install` один раз, затем `npm run ui` и откройте http://127.0.0.1:3000. При первом запуске `claude` попросит войти в аккаунт (откроется браузер; сменить аккаунт — `/login`).

## Что он делает

### Обучает ваш стиль

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-style-en-static.svg">
  <img alt="Три рилса читаются и заполняют профиль стиля, который переходит из проверки в одобренный" src="assets/banner-style-en.svg" width="100%">
</picture>

Вы выбираете, откуда он берётся: ваши опубликованные рилсы (`/learn-style`), авторы, которых вы назвали (`/train-style`), или `neutral-base`, чтобы смонтировать сегодня, а обучить позже. Результат — профиль в `style/styles/<id>/`, который начинается как `en-prueba` (проверка) и становится `aprobado` (одобрен), когда вы так скажете. Всё, что не удалось измерить, остаётся `N/A` с пометкой, чего не хватает.

### Склейки без пустот

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-cuts-en-static.svg">
  <img alt="Повтор, слово-паразит и пауза вычёркиваются, текст утверждается, остальное смыкается" src="assets/banner-cuts-en.svg" width="100%">
</picture>

whisper.cpp расшифровывает исходник на вашем компьютере (русский, украинский, испанский, английский), и Claude предлагает текст без пауз и повторных дублей. Вы утверждаете его, прежде чем что-то будет вырезано. Если стиль просит, дубль ускоряется без изменения высоты голоса. Оригинал никогда не трогается.

### Субтитры и карточки

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-subtitles-en-static.svg">
  <img alt="Субтитр по словам, карточка с ключевым словом и промпт, который печатается сам" src="assets/banner-subtitles-en.svg" width="100%">
</picture>

Субтитры по 2–3 слова с размером и положением из вашего стиля и карточки с ключевыми словами — дословно то, что вы говорите. Когда вы говорите «попросите Claude…», карточка с промптом печатается сама, чтобы зрители могли её скопировать. Для кириллицы используйте шрифт с кириллицей (TikTok Sans или Inter); это проверяет правило R14.

### Режиссёр

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-director-en-static.svg">
  <img alt="Дорожки стикеров, SFX, вставок и демо заполняются; мем убирается, потому что профиль запрещает мемы" src="assets/banner-director-en.svg" width="100%">
</picture>

Claude решает, что и когда появляется: логотипы и стикеры из вашей библиотеки, звуковые эффекты без повторов, ваши скриншоты и демо экрана, записанные через `/record-demo`. Его решения идут в `director-notes.json`, а ваш профиль главнее, если он расходится с черновиком.

### Рендер и проверка

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-render-en-static.svg">
  <img alt="Рендер в final-v1.mp4, громкость −14 LUFS и проверка безопасной зоны, таймингов и наложений" src="assets/banner-render-en.svg" width="100%">
</picture>

Remotion рендерит в 1440×2560 (и в 4K, если исходник в 4K) при −14 LUFS / −1.5 dBTP. Перед этим `validate.ts` проверяет монтаж по фиксированным правилам и сообщает «выполнено X из Y правил (Z N/A)»; после — QA с контактными листами.

### Учится на ваших правках

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-learn-en-static.svg">
  <img alt="Запрос на правку создаёт edit-v3.json, не трогая v2, и дословно сохраняется в истории профиля" src="assets/banner-learn-en.svg" width="100%">
</picture>

`/adjust "<что поменять>"` делает новую версию (предыдущая остаётся только для чтения). Если это общее предпочтение, оно попадает в ваш профиль вашими словами и с датой, так что следующий рилс уже начинается с него.

## Требования

| | macOS | Windows |
|---|---|---|
| Руководство по установке | [docs/install-macos.md](docs/install-macos.md) | [docs/install-windows.ru.md](docs/install-windows.ru.md) |
| Node.js | 24 или новее | 24 или новее |
| Ещё нужно | ffmpeg, whisper.cpp, Python с uv, Chrome | ffmpeg, whisper.cpp, Python с uv, Chrome |
| Claude Code | да | да |
| Отслеживание лица и OCR | Apple Vision | Python (RapidOCR + MediaPipe в `.venv` от uv) |
| Песочница Claude Code | да | нет на обычной Windows (да в WSL2) |

На обычной Windows правила репозитория действуют, но песочницы, которая их обеспечивает, нет. Если модели whisper лежат в другой папке, руководства объясняют `EDITOR_WHISPER_MODELO`, `EDITOR_VAD_MODELO`, `EDITOR_VAD_CLI` и `EDITOR_MODELOS`.

## Как хранится ваш стиль

Каждый стиль — папка в `style/styles/<id>/`:

- `profile.md`: правила простыми словами, что никогда не допускается, эталонные числа (у каждого n и источник) и история ваших правок, дословно и с датой.
- `profile.json`: те же значения для кода, с разделом `motor` (скорость, вырезание пауз, безопасная зона, субтитры, карточки, стикеры и звук).
- `learnings.md`: что сработало и что нет во время обучения.
- `sources.json`: рилсы и профили, по которым он выучен.

Реестр — `style/styles/styles.json` (общий) и `style/styles/styles.local.json` (ваши стили). Стилей может быть несколько; если при монтаже вы не назовёте стиль, Claude спросит какой. Ваш профиль (`creator.json`) и обученные стили остаются только у вас на диске: они в `.gitignore` и не попадают в репозиторий. Подробнее в [style/styles/README.md](style/styles/README.md).

Папки и файлы называются по-английски (`tools/` — инструменты, `projects/` — проекты, `style/` — стили, `library/` — библиотека); флаги скриптов и ключи JSON остались испанскими. Claude всё равно говорит с вами по-русски: для этого в `creator.json` стоит `"idioma": "ru"`. Язык речи в роликах задаётся отдельно: `"idioma_voz"` (`ru`, `uk`, `es`, `en` или `auto`).

## Чего в репозитории НЕТ

Никаких видео, стикеров, звуковых эффектов, мемов, логотипов и файлов шрифтов. Вы добавляете свои и записываете лицензию каждого файла в [library/LICENSES.md](library/LICENSES.md). Шрифты OFL скачиваются с Google Fonts скриптом. Чужого стиля тоже нет: ваш берётся из ваших рилсов или из авторов, которых вы назвали.

## Навыки

| Команда | Что делает |
|---|---|
| `/start` (или «начать») | Пошаговая настройка и первый рилс |
| `/edit` (или «смонтируй это видео») | Монтирует исходник от начала до конца в выбранном стиле |
| `/adjust` (или «поправь…») | Применяет ваши правки к смонтированному рилсу как новую версию |
| `/learn-style` (или «выучи мой стиль») | Учит ваш стиль по вашим опубликованным рилсам |
| `/train-style` (или «обучи стиль как у @x») | Обучает новый стиль по авторам, которых вы назвали |
| `/sfx` | Управляет вашей библиотекой звуковых эффектов |
| `/stickers` | Логотипы брендов и ваши собственные PNG-стикеры |
| `/record-demo` (или «запиши демо») | Записывает демо веб-экрана для вставки в рилс |

## Команды в терминале

Все инструменты можно запускать английскими командами через одну точку входа (испанские флаги скриптов тоже продолжают работать):

```bash
npx tsx tools/reel.ts --help                      # список команд
npx tsx tools/reel.ts edit raw.mp4                # = tools/edit.ts
npx tsx tools/reel.ts edit --slug s --approve-text
npx tsx tools/reel.ts transcribe s --language uk
npx tsx tools/reel.ts render s --version 2 --draft
npm run reel -- validate projects/s/edit-v1.json
```

Флаги тоже английские: `--yes`, `--yes-spend=<сумма>`, `--approve-text`, `--draft`, `--final`, `--output`, `--language`, `--speed`. Полная таблица — в `tools/lib/commands.ts`. Папки и файлы проекта (`projects/`, `edit-vN.json`) называются по-прежнему.

## Навыки для дизайна и видео

Ни один из них не входит в репозиторий: каждый ставится отдельно, со своей лицензией. В [docs/skills.md](docs/skills.md) сказано, для чего каждый и как его поставить:

- **Официальные навыки Remotion** — субтитры, анимация и рендер.
- **UI UX Pro Max** — палитры и шрифты для субтитров, карточек и заголовков.
- **Навыки Эмиля Ковальски** — чтобы анимация ощущалась правильно (кривые, тайминг).
- **BRAG** — для видео запуска проекта.
- **Motion Architect** — для полноценной моушн-графики со сторибордом.

Они объявлены в `.claude/settings.json`, но сами не ставятся: доверьтесь папке и выполните `claude plugin install <имя>@video-editor-architect --scope project` для каждого нужного.

## Ключи и расходы

> [!WARNING]
> **Claude никогда не читает, не печатает и не запрашивает ваши ключи.** Они лежат в `~/.config/claude-editor/.env`, который пишете вы. `npx tsx tools/doctor.ts` только сообщает, есть ли каждый из них.

Расшифровка, нарезка и рендер ничего не стоят сверх вашего тарифа Claude: они идут на вашем компьютере. Необязательные платные части (Apify, чтобы получить рилсы с метриками, Gemini для анализа содержания) требуют вашего «да» в том же сообщении, с заранее названной стоимостью, а скрипты отказываются работать без `--si-gasto=<сумма>`.

## Лицензия Remotion

> [!NOTE]
> Remotion бесплатен для частных лиц, некоммерческих организаций, ознакомления и компаний до 3 человек. Компаниям от 4 человек нужна Remotion Company License. Поскольку `render.ts` вызывает `renderMedia()`, автоматический рендер может считаться «автоматизацией» по их условиям: уточните у Remotion, касается ли это вас. Подробности в [docs/remotion.md](docs/remotion.md).

## Вопросы и ответы

**Нужно ли уметь программировать?**
Нет. `/start` ведёт вас и объясняет каждый шаг. Техническая часть — установить Claude Code и вставить несколько команд.

**Уходят ли мои видео с компьютера?**
Расшифровка (whisper.cpp) и рендер (Remotion) идут на вашем компьютере. То, что Claude читает для режиссуры, например расшифровка и контактные листы, проходит через вашу сессию Claude Code.

**Работает ли на Windows?**
Да. Отслеживание лица и OCR работают на Python вместо Apple Vision, а на обычной Windows нет песочницы (в WSL2 есть). Различия описаны в [руководстве для Windows](docs/install-windows.ru.md).

**Понимает ли он русскую и украинскую речь?**
Да: модель whisper large-v3 многоязычная. Укажите язык в `creator.json` → `idioma_voz`. Есть ограничения: OCR (RapidOCR) читает только латиницу, а часть эвристик режиссёра (выбор ключевых слов для карточек) пока настроена на испанский.

**Можно ли иметь несколько стилей?**
Да. Каждый живёт в своей папке и зарегистрирован в `styles.local.json`. При монтаже Claude спросит, какой использовать, если вы его не назвали.

**Публикует ли он за меня?**
Нет. Он отдаёт готовый MP4 (`output/final-vN.mp4`), а куда его выложить, решаете вы.

**Что если мне что-то не нравится в рилсе?**
Попросите через `/adjust`. Вы получите новую версию, а предыдущая останется как была.

## Участие

Issues и PR — на английском или испанском. Если вы меняете движок, перед PR запустите `npx vitest run` и `npx tsc --noEmit`. Никогда не коммитьте видео, ключи и данные своих рилсов.

## Об авторе

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/banner-series-en-static.svg">
  <img alt="Серия Architect: Jarvis Architect, Motion Architect и Video Editor Architect" src="assets/banner-series-en.svg" width="100%">
</picture>

Video Editor Architect входит в серию Architect от [tododeia](https://tododeia.com) вместе с [Jarvis Architect](https://github.com/Hainrixz/jarvis-architect) и [Motion Architect](https://github.com/Hainrixz/motion-architect). Автор — Энрике Роча ([@soyenriquerocha](https://www.instagram.com/soyenriquerocha)). Оригинальный репозиторий: [Hainrixz/video-editor-architect](https://github.com/Hainrixz/video-editor-architect).

Он вырос из его собственного редактора рилсов: движок тот же, которым он монтирует свои рилсы, только без его данных.

## Лицензия

[MIT](LICENSE). Используйте, меняйте, делитесь.

---

<p align="center">
  Сделано <a href="https://tododeia.com">tododeia.com</a> · <a href="https://www.instagram.com/soyenriquerocha">@soyenriquerocha</a>
</p>
