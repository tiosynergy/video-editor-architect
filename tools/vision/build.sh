#!/bin/bash
# Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
# SPDX-License-Identifier: MIT
# id: er-2f298797
# Compila las herramientas de Vision en Swift → tools/bin/<nombre>.
#
#   tools/vision/build.sh            # compila ocr (lo único que existe en la Fase 1)
#   tools/vision/build.sh ocr face   # compila las que le pases (tools/vision/<nombre>.swift)
#
# Usa la caché de módulos en $TMPDIR (el sandbox solo deja escribir ahí y en el proyecto).
# tools/bin/ está en .gitignore: el binario se regenera con este script.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CACHE="${TMPDIR:-/tmp}/swift-cache"
mkdir -p "$RAIZ/tools/bin" "$CACHE"

if ! command -v swiftc >/dev/null 2>&1; then
	echo "Не получилось собрать: не нахожу swiftc. Следующий шаг: установите Command Line Tools (xcode-select --install, запускаете вы сами)." >&2
	exit 2
fi

nombres=("$@")
if [ ${#nombres[@]} -eq 0 ]; then
	nombres=(ocr)
fi

for nombre in "${nombres[@]}"; do
	fuente="$RAIZ/tools/vision/$nombre.swift"
	salida="$RAIZ/tools/bin/$nombre"
	if [ ! -f "$fuente" ]; then
		echo "Не получилось собрать $nombre: нет tools/vision/$nombre.swift. Следующий шаг: проверьте имя." >&2
		exit 2
	fi
	inicio=$(date +%s)
	if ! swiftc -O -parse-as-library -module-cache-path "$CACHE" "$fuente" -o "$salida"; then
		echo "Не получилось собрать $nombre: swiftc завершился с ошибкой (подробности выше). Следующий шаг: проверьте tools/vision/$nombre.swift." >&2
		exit 1
	fi
	fin=$(date +%s)
	echo "Готово: tools/bin/$nombre ($(( fin - inicio )) s, $(swiftc --version 2>&1 | head -1 | sed -E 's/.*(Swift version [0-9.]+).*/\1/'))"
done
