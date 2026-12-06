# Стикеры

- `logos/`: логотипы брендов, которые вы называете, сделанные через `npx tsx tools/stickers/logo.ts --marcas a,b` из Simple Icons (CC0) или svgl (MIT). Без перекрашивания и искажений.
- `own/`: ваши PNG (рисунки, вырезки, всё, на что у вас есть лицензия), обработанные через `npx tsx tools/stickers/process.ts <папка> --destino library/stickers/own` (macOS).

У каждого файла есть своя строка в `library/LICENSES.md`.
