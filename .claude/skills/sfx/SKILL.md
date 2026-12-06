---
name: sfx
description: Управляет собственной библиотекой звуковых эффектов автора — добавить звуки с лицензией, каталогизировать, подобрать SFX для монтажа без повторов, проверить каталог. Manages the creator's own sound-effects library. Maneja la biblioteca propia de efectos de sonido. Use with /sfx or when they say "поменяй звуки", "больше разных звуков", "добавь этот звук", "change the sounds", "more SFX variety", "add this sound", "cámbiale los sonidos", "más variedad de SFX", "agrega este sonido".
argument-hint: "elegir <slug> | revisar | agregar <файл|папка> | aprobar-pop"
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-2f298797 -->

# /sfx

Отвечайте на языке автора (`creator.json` → `idioma`: ru/es/en).

В репозитории **нет звуков**. Библиотека принадлежит автору: `library/sfx/<категория>/*.wav` (нормализованы: 48 кГц, атака с нулевого сэмпла, пик −1 dBTP) плюс `library/sfx/catalog.json`. У каждого исходного файла есть строка лицензии в `library/LICENSES.md`. Категории: pop, burbuja, pluck, brillo, blip, clic, toque, whoosh, impacto, tecla, glitch и especial (длинные или шуточные звуки, ставятся вручную в `sfx_extra`; длинный звук печати на клавиатуре здесь — то, что используют карточки `prompt`).

## Добавить звуки автора
Только с понятной лицензией: собственные записи, CC0 или лицензия, которой автор владеет. Никогда не скачивайте с сайтов без лицензии; Freesound — только CC0 и скачанное самим автором с записанным URL.
1. Автор кладёт оригиналы в папку внутри проекта (например `library/sfx/_originals/own/`). Оригиналы читаются, никогда не меняются.
2. Создайте `library/sfx/selection.json` файловыми инструментами:
   ```json
   {"fuente": "propios", "carpeta": "library/sfx/_originals/own", "licencia": "собственная запись",
    "archivos": {"<имя без расширения>": {"categoria": "pop"}, "typing": {"categoria": "especial", "nota": "клавиатура"}}}
   ```
   Подсказка без прослушивания: спросите автора, что это за файл, если имя не говорит; короткие щелчки → clic/toque, булькающие → burbuja/pop, свист воздуха → whoosh, длинные или смешные → especial.
3. Каталог: `npx tsx tools/sfx/catalog.ts --sin-red` (нормализует, делает варианты ±1 полутон, пишет каталог). Файлы, которых нет в `selection.json`, упоминаются в отчёте и не попадают в каталог.
4. Необязательно — бесплатные паки CC0 от Kenney (kenney.nl): `npx tsx tools/sfx/catalog.ts` без `--sin-red` скачивает и проверяет их. Их drop/pluck/tick считаются «pop» только после того, как автор прослушает `out/f3-sfx/pop-sheet.wav` и скажет, какие: `--aprobar-pop=1,4,7` (или `=ninguno`).
5. Добавьте по строке на файл в `library/LICENSES.md`.

## Какие источники разрешены
`creator.json` → `sfx.solo_fuentes`: пусто = все источники каталога; `["propios"]` (значение `fuente` из `library/sfx/selection.json`) = только свои. `pick.ts --solo-fuente a,b` или `--todas-las-fuentes` переопределяют это на один запуск. Спросите, прежде чем расширять.

## Подобрать для монтажа
```
npx tsx tools/sfx/pick.ts --edicion projects/<slug>/edit-vN.json --salida projects/<slug>/edit-v(N+1).json
```
Добавляйте `--guardar-historial` только для версии, отрендеренной как финальная (чтобы не повторяться между видео). Правила: ни один файл (и его варианты по высоте) в последних 5 событиях со звуком; ни одна категория больше 2 раз подряд; часть слоёв остаётся без звука; старт в пределах 0–2 кадров от появления.

## Проверить
`npx tsx tools/sfx/catalog.ts --solo-revisar` считает источники по категориям (категории нужно ≥ 5, чтобы попасть в разметку событий). Если библиотека пустая или маленькая, скажите об этом: режиссёр поставит меньше звуков или ни одного.
