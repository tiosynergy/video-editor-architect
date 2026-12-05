'use client';

import {Button, InlineNotification, OverflowMenu, OverflowMenuItem, StructuredListBody, StructuredListCell, StructuredListHead, StructuredListRow, StructuredListWrapper, Tag} from '@carbon/react';
import {Add} from '@carbon/icons-react';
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

	async function setState(id: string, estado: string) {
		try {
			await api(`/api/styles/${id}/state`, {method: 'POST', body: JSON.stringify({estado})});
			await load();
		} catch (e) {
			setError((e as Error).message);
		}
	}

	return (
		<div className="rf-stack">
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h1 className="rf-page-title" style={{margin: 0}}>
					Стили
				</h1>
				<Button renderIcon={Add} href="/styles/new">
					Новый стиль
				</Button>
			</div>
			<p className="rf-muted" style={{maxWidth: '48rem'}}>
				Активный стиль берётся для нового рилса. Мастер задаёт темп, субтитры и сколько слоёв в минуту. Замеры по твоим рилсам и по референсам запускаются в Claude Code (<code>/learn-style</code>, <code>/train-style</code>): там могут быть платные шаги, и цена показывается до запуска.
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
								<div className="rf-row" style={{flexWrap: 'nowrap', justifyContent: 'flex-end'}}>
									{s.active ? (
										<Tag type="cyan">активный</Tag>
									) : s.estado !== 'descartado' ? (
										<Button kind="ghost" size="sm" onClick={() => void activate(s.id)}>
											Сделать активным
										</Button>
									) : null}
									{s.estado !== 'base' ? (
										<Button kind="tertiary" size="sm" href={`/styles/${s.id}`}>
											Настроить
										</Button>
									) : null}
									{s.estado !== 'base' ? (
										<OverflowMenu size="sm" flipped aria-label={`Статус стиля ${s.nombre}`} iconDescription="Статус">
											{s.estado !== 'aprobado' ? <OverflowMenuItem itemText="Утвердить" onClick={() => void setState(s.id, 'aprobado')} /> : null}
											{s.estado !== 'en-prueba' ? <OverflowMenuItem itemText="Вернуть на пробу" onClick={() => void setState(s.id, 'en-prueba')} /> : null}
											{s.estado !== 'descartado' ? <OverflowMenuItem itemText="Отбросить" isDelete onClick={() => void setState(s.id, 'descartado')} /> : null}
										</OverflowMenu>
									) : null}
								</div>
							</StructuredListCell>
						</StructuredListRow>
					))}
				</StructuredListBody>
			</StructuredListWrapper>
		</div>
	);
}
