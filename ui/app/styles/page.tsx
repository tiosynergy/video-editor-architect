'use client';

import {Button, InlineNotification, StructuredListBody, StructuredListCell, StructuredListHead, StructuredListRow, StructuredListWrapper, Tag} from '@carbon/react';
import {useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import type {StyleEntry} from '@/lib/shared/types';

const STATE: Record<string, 'green' | 'blue' | 'gray' | 'red'> = {aprobado: 'green', 'en-prueba': 'blue', base: 'gray', descartado: 'red'};
const STATE_TEXT: Record<string, string> = {aprobado: 'утверждён', 'en-prueba': 'на пробе', base: 'базовый', descartado: 'отброшен'};

export default function StylesPage() {
	const [styles, setStyles] = useState<StyleEntry[]>([]);
	const [error, setError] = useState<string | null>(null);

	const load = () =>
		api<{styles: StyleEntry[]}>('/api/styles')
			.then((d) => setStyles(d.styles))
			.catch((e: Error) => setError(e.message));

	useEffect(() => {
		void load();
	}, []);

	async function activate(id: string) {
		try {
			await api('/api/creator', {method: 'PUT', body: JSON.stringify({estilo_activo: id})});
			await load();
		} catch (e) {
			setError((e as Error).message);
		}
	}

	return (
		<div className="rf-stack">
			<h1 className="rf-page-title">Стили</h1>
			<p className="rf-muted" style={{maxWidth: '48rem'}}>
				Активный стиль берётся для нового рилса. Обучение стиля по твоим рилсам и по референсам пока запускается в Claude Code (<code>/learn-style</code>, <code>/train-style</code>): там могут быть платные шаги, и цена показывается до запуска.
			</p>
			{error ? <InlineNotification kind="error" title="Ошибка" subtitle={error} onClose={() => setError(null)} /> : null}
			<StructuredListWrapper aria-label="Стили">
				<StructuredListHead>
					<StructuredListRow head>
						<StructuredListCell head>Стиль</StructuredListCell>
						<StructuredListCell head>Статус</StructuredListCell>
						<StructuredListCell head>Описание</StructuredListCell>
						<StructuredListCell head> </StructuredListCell>
					</StructuredListRow>
				</StructuredListHead>
				<StructuredListBody>
					{styles.map((s) => (
						<StructuredListRow key={s.id}>
							<StructuredListCell>
								<strong>{s.nombre}</strong>
								<div className="rf-muted" style={{fontSize: '0.8rem'}}>
									{s.id}
								</div>
							</StructuredListCell>
							<StructuredListCell>
								<Tag type={STATE[s.estado] ?? 'gray'} size="sm">
									{STATE_TEXT[s.estado] ?? s.estado}
								</Tag>
							</StructuredListCell>
							<StructuredListCell>{s.resumen}</StructuredListCell>
							<StructuredListCell>
								{s.active ? (
									<Tag type="cyan">активный</Tag>
								) : s.estado !== 'descartado' ? (
									<Button kind="ghost" size="sm" onClick={() => void activate(s.id)}>
										Сделать активным
									</Button>
								) : null}
							</StructuredListCell>
						</StructuredListRow>
					))}
				</StructuredListBody>
			</StructuredListWrapper>
		</div>
	);
}
