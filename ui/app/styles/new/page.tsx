'use client';

import {SkeletonText} from '@carbon/react';
import {useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {StyleWizard} from '@/components/styles/StyleWizard';
import type {StyleEntry} from '@/lib/shared/types';

export default function NewStylePage() {
	const [styles, setStyles] = useState<StyleEntry[] | null>(null);
	useEffect(() => {
		api<{styles: StyleEntry[]}>('/api/styles')
			.then((d) => setStyles(d.styles))
			.catch(() => setStyles([]));
	}, []);
	return (
		<div className="rf-stack">
			<h1 className="rf-page-title">Новый стиль</h1>
			{styles ? <StyleWizard styles={styles} /> : <SkeletonText paragraph lineCount={5} />}
		</div>
	);
}
