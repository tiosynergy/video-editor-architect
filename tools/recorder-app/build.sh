#!/bin/sh
# Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
# SPDX-License-Identifier: MIT
# id: er-2f298797
# Arma tools/bin/GrabadorVentana.app (Swift + ScreenCaptureKit) y la firma ad-hoc con codesign.
#
#   sh tools/recorder-app/build.sh            # compila solo si algo cambió
#   sh tools/recorder-app/build.sh --forzar   # compila aunque esté al día
#
# Por qué una app y no un binario suelto: macOS guarda el permiso de Grabación de pantalla (TCC) para la app que
# lo pide. Abierta con `open -a`, la responsable es GrabadorVentana y no la terminal de Claude.
#
# Ojo: la firma ad-hoc cambia con cada binario nuevo, y macOS ata el permiso a la firma. Después de recompilar,
# macOS vuelve a pedir el permiso. Por eso este script NO recompila si las fuentes, el Info.plist, el script y la
# versión de swiftc no cambiaron (huella en Contents/Resources/huella.txt).
#
# Corre dentro del sandbox (swiftc y codesign solo escriben en el proyecto y en $TMPDIR).
# tools/bin/ está en .gitignore: la app se regenera con este script.
set -eu

RAIZ=$(cd "$(dirname "$0")/../.." && pwd)
DIR="$RAIZ/tools/recorder-app"
FUENTES="$DIR/Sources/RecorderWindow"
PLIST="$DIR/Info.plist"
APP="$RAIZ/tools/bin/GrabadorVentana.app"
CACHE="${TMPDIR:-/tmp}/swift-cache"
TEMPORAL="${TMPDIR:-/tmp}/cev-grabador-app-$$"
ID=local.claude-editor.grabador-ventana

fallo() {
	echo "Не получилось собрать GrabadorVentana: $1. Следующий шаг: $2." >&2
	rm -rf "$TEMPORAL"
	exit "${3:-1}"
}

command -v swiftc >/dev/null 2>&1 || fallo "не нахожу swiftc" "установите Command Line Tools (xcode-select --install, запускаете вы сами)" 2
command -v codesign >/dev/null 2>&1 || fallo "не нахожу codesign" "установите Command Line Tools (xcode-select --install, запускаете вы сами)" 2

VERSION_SWIFT=$(swiftc --version 2>&1 | head -1)
HUELLA=$({
	cat "$FUENTES"/*.swift "$PLIST" "$DIR/build.sh"
	echo "$VERSION_SWIFT"
} | shasum -a 256 | cut -d' ' -f1)

if [ "${1:-}" != "--forzar" ] && [ -f "$APP/Contents/Resources/huella.txt" ] &&
	[ "$(cat "$APP/Contents/Resources/huella.txt")" = "$HUELLA" ] && codesign --verify --strict "$APP" 2>/dev/null; then
	echo "GrabadorVentana уже актуален (отпечаток ${HUELLA%"${HUELLA#????????????}"}…): не пересобираю, чтобы не потерять разрешение на запись экрана."
	exit 0
fi

mkdir -p "$CACHE" "$RAIZ/tools/bin" "$TEMPORAL/GrabadorVentana.app/Contents/MacOS" "$TEMPORAL/GrabadorVentana.app/Contents/Resources"
inicio=$(date +%s)
swiftc -O -swift-version 5 -module-cache-path "$CACHE" -target arm64-apple-macos15.0 -module-name GrabadorVentana \
	"$FUENTES"/*.swift -o "$TEMPORAL/GrabadorVentana.app/Contents/MacOS/RecorderWindow" ||
	fallo "swiftc завершился с ошибкой (подробности выше)" "проверьте tools/recorder-app/Sources" 1
cp "$PLIST" "$TEMPORAL/GrabadorVentana.app/Contents/Info.plist"
plutil -lint "$TEMPORAL/GrabadorVentana.app/Contents/Info.plist" >/dev/null || fallo "Info.plist невалиден" "проверьте tools/recorder-app/Info.plist" 1
printf '%s\n' "$HUELLA" >"$TEMPORAL/GrabadorVentana.app/Contents/Resources/huella.txt"

# Firma ad-hoc ("-"): no usa llavero ni certificados.
codesign --force --sign - --identifier "$ID" --timestamp=none "$TEMPORAL/GrabadorVentana.app" ||
	fallo "codesign no pudo firmar la app" "revisa el detalle de arriba" 1
codesign --verify --strict "$TEMPORAL/GrabadorVentana.app" || fallo "подпись не прошла проверку" "запустите снова с --forzar" 1

# Antes de instalarla: sus pruebas internas (no necesitan permisos).
if ! "$TEMPORAL/GrabadorVentana.app/Contents/MacOS/RecorderWindow" --autoprueba >"$TEMPORAL/autoprueba.txt" 2>&1; then
	cat "$TEMPORAL/autoprueba.txt" >&2
	fallo "самопроверка не прошла" "посмотрите проверки, отмеченные ✘ выше" 1
fi
resumen=$(tail -1 "$TEMPORAL/autoprueba.txt")

rm -rf "$APP"
mv "$TEMPORAL/GrabadorVentana.app" "$APP"
rm -rf "$TEMPORAL"
fin=$(date +%s)
echo "Готово: tools/bin/GrabadorVentana.app ($((fin - inicio)) s, $VERSION_SWIFT)"
echo "  Подпись ad-hoc, идентификатор $ID. $resumen"
echo "  Первая запись: macOS попросит разрешение на запись экрана для GrabadorVentana."
