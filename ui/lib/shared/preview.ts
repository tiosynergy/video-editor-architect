import type {PreviewSource, ProjectDetail} from './types';

/**
 * What the editor works on (the layers, the timeline): the director's current work or a version. When it changes (the
 * text was approved again: the layers moved from the latest version to the new direction.json), the preview follows it;
 * the older sources stay in the list to pick by hand.
 */
export function editingSourceOf(project: Pick<ProjectDetail, 'layersSource' | 'previewSources'>): PreviewSource | null {
	const m = /^edit-v(\d+)\.json$/.exec(project.layersSource ?? '');
	const s: PreviewSource | null = project.layersSource === 'direction.json' ? 'direccion' : m ? `v${Number(m[1])}` : null;
	return s && project.previewSources.includes(s) ? s : null;
}
