# СТАТУС

Статус: аудит испанского завершён — всё, что видит автор (сообщения инструментов, отчёты, MG-Studio, навыки, документация, текст в видео), по-русски; имена папок и файлов английские, старые данные читаются и переносятся сами.

## Что сделано

- 2026-12-07: MG-Studio → «Настройки» → панель «Skills»: список скиллов проекта (.claude/skills) и личных (~/.claude/skills), включение и выключение через `skillOverrides` в `.claude/settings.local.json` (так же, как меню /skills в Claude Code), установка из GitHub по ссылке на репозиторий, папку или SKILL.md: сначала предпросмотр (имя, описание, файлы, allowed-tools, программы, команды при загрузке, хуки, текст SKILL.md), установка только после галочки доверия и именно того коммита, который показан. Ставится в личную папку, поэтому в git проекта ничего не попадает; имя, совпадающее со скиллом проекта, не ставится (личный заменил бы его). Удаление с подтверждением переносит папку в ~/.claude/mg-studio/removed-skills. /adjust выключить нельзя: на нём «Правка словами» (ui/lib/server/skills.ts, ui/components/SkillsPanel.tsx).
- 2026-12-07: MG-Studio → «Настройки» → панель «Claude Code»: подключён ли Claude Code и под каким аккаунтом (`claude auth status --json`), вход через claude.ai (там можно «Continue with Google») или Anthropic Console штатным `claude auth login` с полем для кода со страницы входа, выход (`claude auth logout`) с подтверждением. Ключи и пароли MG-Studio не видит и не принимает. «Правка словами» при «Not logged in» показывает ссылку на «Настройки» (ui/lib/server/claude-auth.ts, ui/components/ClaudeConnectionPanel.tsx).

- 2026-12-06: аудит испанского (PR 22–26). Английские имена папок и файлов (`projects/`, `tools/`, `style/`, `edit-vN.json`, `cover-vN.jpg`, `mascots/`, `ai/`, `_attempts.json`…) с миграцией старых имён в `tools/lib/migrate.ts` и запасным чтением старых путей. По-русски: сообщения основного потока монтажа, обучение стиля, SFX, стикеры, демо экрана, Python-зрение, сборка Swift, строки «Использование», шаблоны стиля и `neutral-base`, калибровки, `library/LICENSES.md`, скрипты шрифтов, MG-Studio, `STATUS.md`, `docs/research-sources.md`. Главный README теперь русский (`README.md`), испанский — `README.es.md`.
- 2026-12-06: whisper в Windows без перезапуска: lib/platform.ts → binarioWhisper() ищет whisper-cli и whisper-vad-speech-segments в окружении процесса, в HKCU\Environment (то, что записал setx), рядом с whisper-cli, в PATH и в папке установщика (~/.cache/video-editor/whisper). Используют transcribe.ts, doctor.ts и match.ts.
- 2026-12-06: ~1900 текстов инструментов переведены на русский (аргументы fallo(), консоль, строки doctor, план установщика, подробности validate). i18n: язык по умолчанию ru; EDITOR_IDIOMA (окружение) главнее creator.json; vitest.config.ts задаёт EDITOR_IDIOMA=ru, чтобы тесты не зависели от creator.json конкретной машины.
- 2026-12-05: тесты в Windows (падало 31 → 0) и CI (.github/workflows/ci.yml: ubuntu + windows, Node из engines, ffmpeg, tsc и vitest на push/PR в dev и main). Причины: `npx`/`.bin/tsx` не запускаются без shell в Windows (новый tools/lib/tsx.ts: node + tsx/cli; также edit.ts и learn.ts); хук guard-bash.mjs никогда не срабатывал в Windows (сравнивал argv[1] через split('/')); пути в JSON сохранялись с `\` (manifest вставок, источник профиля, снимки review.json → теперь с `/`); `~` в keys.ts с `/`; Python с PYTHONIOENCODING и PYTHONUTF8; тесты, которые предполагали POSIX-пути, chmod (в Windows используется icacls) и HOME (в Windows USERPROFILE). Тесты на EDL f0 требуют tests/fixtures/{clip-6s.mp4,sticker.png,pop.mp3} (HAY_FIXTURES_EDL), которые не версионируются.
- 2026-12-05: язык речи настраивается. `creator.json` → `idioma_voz` (`es`, `en`, `uk`, `ru`, `auto`; null = как `idioma`) и `transcribe.ts --idioma X`. Используют transcribe.ts, второе мнение, measure-layers.ts, match.ts и A/B в qa (lib/ab.ts).
- 2026-12-05: R14 в validate.ts (src/style/writing-systems.ts): кириллица шрифтом без кириллицы — ОШИБКА. С кириллицей: TikTok Sans, Inter, Caveat, JetBrains Mono, Press Start 2P. Без кириллицы: Instrument Sans, Instrument Serif, Anton.
- 2026-12-05: шрифты в Windows: Inter, собранный на Windows x64, получается с другим sha256 (skia-pathops меняет контуры; ширины букв те же). Эти sha256 приняты как альтернативные (lib/ofl-fonts.ts и src/style/fonts.ts).
- 2026-12-05: субтитры: предлоги и союзы в украинском и русском не закрывают субтитр.
- 2026-12-05: русский, шаг 1: `creator.json` → `idioma` принимает `ru`; CLAUDE.md, 8 навыков и агент revisor-qa по-русски, с фразами вызова на ru/es/en; docs/install-windows.ru.md.
- 2026-12-05: русский, шаг 2: навыки переименованы на английский (старое имя осталось в описании). `tools/reel.ts` + `lib/commands.ts`: 33 команды и ~130 флагов на английском переводятся на скрипты. npm: `setup`, `reel`, `prepare-public`.

## Что дальше

- Эвристики режиссёра рассчитаны на испанскую речь (lib/director/moments.ts, typing.ts, text.ts): при речи на украинском или русском они не находят шаги, списки и продиктованные промпты. Нужна их версия для этих языков.
- OCR (RapidOCR в Windows/Linux) читает только латиницу: обучение стиля по рилсам с кириллическими субтитрами и OCR секретов кириллицу не читают.
- Исключения песочницы для `reel.ts` (render, qa, transcribe, edit…) и `npm run setup` в .claude/settings.json не добавлены (это изменение безопасности, решает Igor). Без них на macOS эти команды через reel.ts идут в песочнице и падают; в Windows песочницы нет.
- Видео-фикстуры (tests/fixtures/) не версионируются: в CI и в новых клонах 8 тестов EDL f0 пропускаются. Нужен скрипт, который сделает их через ffmpeg.
- Старые записи задач в MG-Studio (`projects/_logs/mg-studio-jobs.json`) остались на испанском: их можно очистить, если Igor скажет «да».

## Решения

- 2026-12-07: скиллы из GitHub ставятся в личную папку Claude Code (~/.claude/skills), а не в .claude/skills проекта: их видит и `claude -p` «Правки словами», а чужой код не попадает в репозиторий.
- 2026-12-06 (Igor): всё, что видит автор, по-русски, без английской версии рядом. Имена папок и файлов английские. Команды для автора английские. Ключи JSON, флаги CLI и значения-метки (BLOQUEADA, префиксы `supuesto`/`plantilla`, `medido:`, значения `no_va`, ключи этапов, `fuente` = `mascota`/`ia`) остаются испанскими: это внутренний контракт.
- Старые проекты и стили продолжают работать: миграция переименовывает старые имена, а читатели понимают и старые пути.
- `idioma` (сообщения es/en/ru) и `idioma_voz` (на каком языке вы говорите) — разные поля.
- Остаётся large-v3: это откалиброванная модель (style/calibration-timing.json), и украинский она распознаёт лучше, чем small.
