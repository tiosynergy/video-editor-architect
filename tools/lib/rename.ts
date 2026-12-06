/**
 * renameSync que aguanta Windows: si el destino está abierto un instante (MG-Studio lo está leyendo, el antivirus o el
 * indexador lo revisan), rename falla con EPERM/EACCES/EBUSY. Se reintenta unas veces con espera corta; si sigue
 * fallando, se copia encima y se borra el temporal. En macOS/Linux el primer intento basta.
 */
import {copyFileSync, renameSync, rmSync} from 'node:fs';

const TRANSITORIOS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const ESPERAS_MS = [20, 50, 100, 200, 400, 800];

const dormir = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function renombrarSeguro(desde: string, hacia: string): void {
	let ultimo: unknown;
	for (let intento = 0; intento <= ESPERAS_MS.length; intento++) {
		try {
			renameSync(desde, hacia);
			return;
		} catch (error) {
			const codigo = (error as NodeJS.ErrnoException).code;
			if (!codigo || !TRANSITORIOS.has(codigo)) throw error;
			ultimo = error;
			if (intento < ESPERAS_MS.length) dormir(ESPERAS_MS[intento]);
		}
	}
	try {
		copyFileSync(desde, hacia);
		rmSync(desde, {force: true});
	} catch {
		throw ultimo;
	}
}
