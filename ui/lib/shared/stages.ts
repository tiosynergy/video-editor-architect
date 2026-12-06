/**
 * Stage names of tools/edit.ts. Older edit.json records and logs still carry the Spanish names:
 * they are shown in Russian (Igor's rule: no Spanish in the UI).
 */
const STAGE_RU: Record<string, string> = {
	'transcribir': 'транскрипция',
	'cortes (propuesta)': 'нарезка (предложение)',
	'cortes (texto aprobado)': 'нарезка (утверждённый текст)',
	'base': 'база',
	'cara': 'лицо',
	'cara (base reencuadrada)': 'лицо (перекадрированная база)',
	'encuadre': 'кадрирование',
	'subtítulos': 'субтитры',
	'dirección (borrador)': 'режиссура (черновик)',
	'borrador': 'черновик',
	'QA del borrador': 'QA черновика',
	'QA final': 'финальный QA',
	'render final': 'финальный рендер',
	'validar': 'проверка',
};

export function stageName(name: string): string {
	return STAGE_RU[name.trim()] ?? name;
}
