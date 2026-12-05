# ESTADO

Estado: comandos en inglés (paso 2): skills /start, /edit, /adjust, /learn-style, /train-style, /record-demo; entrada única `herramientas/reel.ts <command>` con banderas en inglés; `npm run setup`. Los scripts y nombres en español siguen igual.

## Qué se hizo

- 2026-12-05: pruebas en Windows (31 fallaban → 0; 1547 pasan, 77 saltadas) y CI (.github/workflows/ci.yml: ubuntu + windows, Node de engines, ffmpeg, tsc y vitest en push/PR a dev y main). Causas: `npx`/`.bin/tsx` no se lanzan sin shell en Windows (nuevo herramientas/lib/tsx.ts: node + tsx/cli; también editar.ts y aprender.ts); el hook vigilar-bash.mjs no corría nunca en Windows (comparaba argv[1] con split('/')); rutas guardadas en JSON con `` (manifest de inserts, origen del perfil, capturas de revision.json → ahora con `/`); `~` de llaves.ts con `/`; Python con PYTHONIOENCODING y PYTHONUTF8 (alineación, fonttools, doctor, visión); pruebas que asumían rutas POSIX, chmod (en Windows se usa icacls) y HOME (Windows usa USERPROFILE). biblioteca/LICENCIAS.md ya tiene las filas OFL de las 8 familias. Las pruebas que usan la EDL f0 piden pruebas/fixtures/{clip-6s.mp4,sticker.png,pop.mp3} (HAY_FIXTURES_EDL), que no se versionan.
- 2026-12-05: idioma de la voz configurable. `creador.json` → `idioma_voz` (`es`, `en`, `uk`, `ru`, `auto`; null = el de `idioma`) y `transcribir.ts --idioma X`. Lo usan transcribir.ts, la segunda opinión, medir-capas.ts, emparejar.ts y el A/B de qa (lib/ab.ts). Con `es` los argumentos de whisper no cambian (la caché sigue valiendo).
- 2026-12-05: R14 en validar.ts (src/estilo/escrituras.ts): texto en cirílico con una fuente que no lo trae FALLA. Con cirílico: TikTok Sans, Inter, Caveat, JetBrains Mono, Press Start 2P. Sin cirílico: Instrument Sans, Instrument Serif, Anton (google/fonts METADATA.pb, commit fijo).
- 2026-12-05: fuentes en Windows: Inter instanciado en Windows x64 sale con otro sha256 (skia-pathops cambia contornos; los avances de las letras son idénticos). Se aceptan esos sha256 como alternos (lib/fuentes-ofl.ts y src/estilo/fuentes.ts); ya instaladas las 9 familias.
- 2026-12-05: subtítulos: preposiciones y conjunciones en ucraniano y ruso no cierran un subtítulo.

- 2026-12-05: paso 1 del ruso. `creador.json` → `idioma` acepta `ru`; i18n.ts tiene el diccionario `ru` (fallo, validar, reporte). CLAUDE.md y las 8 skills y el agente revisor-qa en ruso, con frases de invocación en ru/es/en. Nuevos: README.ru.md y docs/ustanovka-windows.ru.md. Los ~660 mensajes `fallo(...)` escritos en línea en las herramientas siguen en español.
- 2026-12-05: i18n: la caché del idioma también mira el tamaño de creador.json (en Windows dos escrituras seguidas tenían el mismo mtime y devolvía el idioma viejo).

- 2026-12-05: paso 2. Skills renombradas al inglés (el nombre viejo queda en la descripción). `herramientas/reel.ts` + `lib/comandos.ts`: 33 comandos y ~130 banderas en inglés que se traducen a los scripts en español (pruebas en comandos.test.ts). npm: `setup`, `reel`, `prepare-public` (quedan `instalar` y `preparar`). READMEs y guías usan `npm run setup -- --yes`.

## Qué sigue

- El instalador baja whisper large-v3 (entiende ucraniano); no hace falta el modelo small.
- Heurísticas del director en español (lib/director/momentos.ts, tecleo.ts, texto.ts): con voz en ucraniano no detectan pasos, listas ni prompts dictados. Falta su versión en ucraniano.
- OCR (RapidOCR en Windows/Linux) solo lee alfabeto latino: aprender estilo de reels con subtítulos en cirílico y el OCR de secretos no leen cirílico.
- Exclusiones del sandbox para `reel.ts` (render, qa, transcribe, edit…) y `npm run setup` en .claude/settings.json: no se agregaron (cambio de seguridad, lo decide Igor). Sin ellas, en macOS esos comandos vía reel.ts corren en el sandbox y fallan; en Windows no hay sandbox. Claude sigue corriendo los scripts en español.
- Traducir al ruso los ~660 mensajes `fallo(...)` en línea (hoy solo los prefijos de i18n están en ruso).
- Fixtures de video (pruebas/fixtures/) no se versionan: en CI y en clones nuevos 8 pruebas de la EDL f0 se saltan. Falta un script que los genere con ffmpeg.

## Decisiones

- `idioma` (mensajes es/en/ru) e `idioma_voz` (lo que dices) son campos separados: un creador puede hablar ucraniano y leer las herramientas en inglés.
- Paso 1 del ruso sin renombrar archivos, carpetas, flags ni campos: el código y los nombres siguen en español hasta el paso 2.
- Se queda large-v3: es el modelo calibrado (estilo/calibracion-tiempos.json) y reconoce ucraniano mejor que small.
