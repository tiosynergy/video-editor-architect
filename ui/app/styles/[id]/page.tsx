'use client';

import {InlineNotification, SkeletonText} from '@carbon/react';
import {useParams} from 'next/navigation';
import {useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {StyleWizard} from '@/components/styles/StyleWizard';
import type {StyleForm} from '@/lib/shared/style';
import type {StyleEntry} from '@/lib/shared/types';

export default function EditStylePage() {
	const {id} = useParams<{id: string}>();
	const [data, setData] = useState<{form: StyleForm; editable: boolean} | null>(null);
	const [styles, setStyles] = useState<StyleEntry[]>([]);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		api<{form: StyleForm; editable: boolean}>(`/api/styles/${id}`)
			.then(setData)
			.catch((e: Error) => setError(e.message));
		api<{styles: StyleEntry[]}>('/api/styles')
			.then((d) => setStyles(d.styles))
			.catch(() => setStyles([]));
	}, [id]);
	return (
		<div className="rf-stack">
			<h1 className="rf-page-title">Настройка стиля</h1>
			{error ? <InlineNotification kind="error" title="Стиль не открылся" subtitle={error} hideCloseButton /> : null}
			{data && !data.editable ? <InlineNotification kind="info" hideCloseButton title="Базовый стиль не меняется" subtitle="Создай новый стиль на его основе на странице «Стили»." /> : null}
			{data?.editable ? <StyleWizard initial={data.form} styles={styles} /> : !error && !data ? <SkeletonText paragraph lineCount={5} /> : null}
		</div>
	);
}
