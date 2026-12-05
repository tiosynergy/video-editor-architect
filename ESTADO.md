# ESTADO

Estado: el editor ya transcribe en ucraniano (y ruso o auto) con `idioma_voz` en creador.json; validar.ts marca las fuentes sin cirílico (R14).

## Qué se hizo

- 2026-12-05: idioma de la voz configurable. `creador.json` → `idioma_voz` (`es`, `en`, `uk`, `ru`, `auto`; null = el de `idioma`) y `transcribir.ts --idioma X`. Lo usan transcribir.ts, la segunda opinión, medir-capas.ts, emparejar.ts y el A/B de qa (lib/ab.ts). Con `es` los argumentos de whisper no cambian (la caché sigue valiendo).
- 2026-12-05: R14 en validar.ts (src/estilo/escrituras.ts): texto en cirílico con una fuente que no lo trae FALLA. Con cirílico: TikTok Sans, Inter, Caveat, JetBrains Mono, Press Start 2P. Sin cirílico: Instrument Sans, Instrument Serif, Anton (google/fonts METADATA.pb, commit fijo).
- 2026-12-05: fuentes en Windows: Inter instanciado en Windows x64 sale con otro sha256 (skia-pathops cambia contornos; los avances de las letras son idénticos). Se aceptan esos sha256 como alternos (lib/fuentes-ofl.ts y src/estilo/fuentes.ts); ya instaladas las 9 familias.
- 2026-12-05: subtítulos: preposiciones y conjunciones en ucraniano y ruso no cierran un subtítulo.

## Qué sigue

- El instalador baja whisper large-v3 (entiende ucraniano); no hace falta el modelo small.
- Heurísticas del director en español (lib/director/momentos.ts, tecleo.ts, texto.ts): con voz en ucraniano no detectan pasos, listas ni prompts dictados. Falta su versión en ucraniano.
- OCR (RapidOCR en Windows/Linux) solo lee alfabeto latino: aprender estilo de reels con subtítulos en cirílico y el OCR de secretos no leen cirílico.
- Los mensajes de las herramientas siguen en es/en (`idioma`).
- Las suites con 21 pruebas que fallan en Windows (rutas, permisos, cp1251) ya fallaban antes de este cambio.

## Decisiones

- `idioma` (mensajes es/en) e `idioma_voz` (lo que dices) son campos separados: un creador puede hablar ucraniano y leer las herramientas en inglés.
- Se queda large-v3: es el modelo calibrado (estilo/calibracion-tiempos.json) y reconoce ucraniano mejor que small.
