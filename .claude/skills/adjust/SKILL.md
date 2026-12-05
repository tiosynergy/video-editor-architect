---
name: adjust
description: Применяет правки автора к уже смонтированному рилсу («опусти стикер», «убери этот звук», «поменяй карточку», «короче заголовок») в новой версии, не трогая предыдущую; если это общее предпочтение, сохраняет его в профиль стиля. Applies the creator's corrections as a new version. Aplica correcciones en una versión nueva. Use with /adjust "<change>" or when they say "поправь", "исправь в рилсе", "поменяй карточку", "опусти стикер", "убери звук", "adjust", "fix this in the reel", "change the card", "ajusta", "cámbiale", "baja el sticker", "quita ese sonido". Formerly /ajustar (the old Spanish name still means this skill).
argument-hint: "\"<что изменить>\" [slug]"
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-2f298797 -->

# /adjust "<правка>"

Отвечайте на языке автора (`creador.json` → `idioma`: ru/es/en).

1. **Найдите проект и версию:** автор называет slug, или это последний смонтированный (`ls -t proyectos/ | head`). Версия — самая большая `edicion-vN.json`.
2. **Скопируйте версию:** `npx tsx herramientas/ajustar.ts <slug> --desde N` создаёт `edicion-v(N+1).json` (vN остаётся только для чтения).
3. **Правьте новую версию** файловыми инструментами, меняя ТОЛЬКО то, что попросили. Примеры:
   - «опусти k2 на 100 px» → `stickers[id=k2].caja.y += 100` (координаты базы 1080×1920; `caja.x`/`caja.y` = центр).
   - «убери SFX на k5» → `stickers[id=k5].sfx = null`.
   - «поменяй карточку „Бесплатно“ на „Без затрат“» → `tarjetas[id=…].texto`.
   - «заголовок должен говорить …» → `titular.texto` (2 строки через `\n`, ≤ 24 символа каждая).
   - Новый стикер: сделайте через `/stickers` (логотип или собственный PNG) и добавьте с таймингом; его SFX даёт `npx tsx herramientas/sfx/elegir.ts --edicion <v(N+1)> --salida <v(N+2)>`.
4. **Проверьте разницу:** `npx tsx herramientas/ajustar.ts <slug> --desde N` (если v(N+1) уже есть, он её проверяет и печатает изменения). Там должно быть ровно то, что просили.
5. **Рендер:** `npx tsx herramientas/render.ts <slug> --version N+1` и `npx tsx herramientas/qa.ts <slug> --version N+1` (исключены: каждый один в своём вызове Bash). Покажите, что изменилось, с числами.
6. **Общие предпочтения** («никогда не ставь стикеры выше X», «карточки крупнее», «быстрее»): кроме правки, сохраните это в активном стиле (`notas-director.json` → `estilo` или `creador.json` → `estilo_activo`):
   - Слова автора, **дословно и с датой**, в историю `estilo/estilos/<id>/perfil.md`, и обновлённое правило над ней.
   - Значение, которое читает движок (скорость, вырезание пауз, безопасная зона, можно ли перекрывать лицо, темп) → `perfil.json` → `motor` (форма в `herramientas/lib/perfil-estilo.ts`), с `decision`, где цитируются его слова.
   - Правило, которое стоит проверять автоматически (и которое профиль не может выразить) → предложите новое правило в `herramientas/validar.ts` с тестом и дождитесь «да», прежде чем менять код.
   - Предложите по коммиту на каждую правку, с сообщением на языке автора.

Никогда не перезаписывайте версию или уже сданный финал.
