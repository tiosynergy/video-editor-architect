// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
import {defineConfig} from 'vitest/config';

// Pruebas unitarias del editor: corren en Node, sin red y sin tocar tus archivos originales.
// Las pruebas largas de integración no van aquí: son scripts en tests/integration/.
export default defineConfig({
	test: {
		include: ['tests/unit/**/*.test.ts'],
		environment: 'node',
		testTimeout: 60_000,
		// Las pruebas no leen el creator.json de tu máquina: el idioma de los mensajes queda fijo.
		env: {EDITOR_IDIOMA: 'ru'},
	},
});
