---
name: record-demo
description: Записывает демо веб-экрана (Chrome, 2560×1600) с кликами, прокруткой и зумом по клику, чтобы вставить его в рилс. Records a web screen demo to use as an insert. Graba una demo de pantalla web para meterla como insert. Use with /record-demo <url> or when the director needs to show a site or tool on screen, or they say "запиши демо", "покажи сайт", "record a demo", "show the site", "graba una demo", "muestra la página". Formerly /grabar-demo (the old Spanish name still means this skill).
argument-hint: "<url> [что показать]"
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-2f298797 -->

# /record-demo <url>

Отвечайте на языке автора (`creador.json` → `idioma`: ru/es/en).

Запись идёт через `herramientas/grabador/estudio.ts` (исключённая команда: **одна** в своём вызове Bash, без `cd`, `&&` и пайпов).

1. **Slug и папка:** `demos/<slug>/` (например `reel12-github`). Создайте файловыми инструментами:
   - `sitios.txt`: по домену на строку; переход за пределы списка блокируется.
   - `guion.json`: `{version:1, descripcion, tema, pasos:[…]}`.
     - Шаги: `ir` (url), `esperar` (мс), `scroll` (px, duracion_ms), `clic` (css-селектор или role + name), `escribir` (текст; `sensible:true`, если его нельзя сохранять), `tecla`, `captura`.
     - Риск: у каждого шага есть `riesgo`: `lectura`, `escritura`, `gasto` или `publica`. Всё, что не чтение, завершается с кодом 3 до запуска, если в сценарии нет `aprobado: true` **с «да» автора в этом сообщении**.
     - Тема: по умолчанию `oscuro` (белый текст поверх хорошо читается). `oscuro-forzado` для сайтов без тёмной темы, `claro` — только если автор просит или так сказано в его профиле стиля (`perfil.json` → `demos.tema`).
   - `ocultar.json` (необязательно): дополнительные CSS-селекторы для размытия (помимо паролей, карт и полей с токенами).
2. **Сначала осмотреть** (необязательно): `npx tsx herramientas/grabador/estudio.ts explorar <url> --slug <slug> --sin-sesion` оставляет PNG в `demos/<slug>/capturas/`, чтобы увидеть страницу и выбрать селекторы.
3. **Записать:** `npx tsx herramientas/grabador/estudio.ts grabar <slug> --guion demos/<slug>/guion.json --sin-sesion` (уберите `--sin-sesion`, если сайту нужна сессия автора). Результат: `toma.mp4` (CFR 30, 2560×1600), `eventos.json` (клики и прокрутка, без набранного текста) и `revision.json`.
4. **Секреты:** если `revision.json` говорит BLOQUEADA, не используйте запись и не одобряйте её сами. Посмотрите, на какой секунде и где находка. Если рилсу эта часть не нужна, сократите сценарий, чтобы её обойти, и запишите снова с `--reemplazar` (предыдущий дубль остаётся в `anteriores/`). Если нужна, скажите автору, что обнаружено (без самих данных), и что одобряет он сам: `! npx tsx herramientas/grabador/estudio.ts revision <slug> --aprobar`. OCR секретов читает только латиницу: проверьте глазами экраны с кириллицей.
5. **Поставить в рилс:** в `notas-director.json` → `inserts` (или прямо в EDL) вставка `tipo:"demo"` с `asset:"demos/<slug>/toma.mp4"`, `eventos:"demos/<slug>/eventos.json"`, `layout:"pantalla-completa"` (вертикальное кадрирование с зумом по клику) или `"tarjeta"` (горизонтальная плашка), `trim_desde` и таймингом. `DemoPantalla` рисует зум, курсор и круги от кликов. Держите длину такой, какую просит стиль.

**Сессия:** для сайтов со входом автор один раз входит вручную: `! npx tsx herramientas/grabador/estudio.ts --login <url>` (это не записывает и не читает cookies). Claude никогда не вводит пароли и не смотрит профиль браузера.
**Терминал:** чтобы показать команды, используйте анимированное демо терминала (`demos/<slug>/<x>.terminal.json`, контракт в `src/estilo/terminal.ts`) как вставку `tipo:"demo"` с этим файлом; никогда не выдумывайте вывод, которого инструмент не дал бы. Нативное окно можно записать через `npx tsx herramientas/grabador/ventana.ts --app Terminal --segundos 10 --salida demos/<slug>/terminal.mp4` (исключена; нужно разрешение на запись экрана).
