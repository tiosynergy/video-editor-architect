/** Types shared by the server (route handlers) and the client components. */

export type Checkpoint = 'texto' | 'direccion' | 'revision' | 'listo' | null;

export type StageRecord = {etapa: string; inicio: string; duracion_s: number; ok: boolean};

export type ProjectSummary = {
	slug: string;
	checkpoint: Checkpoint;
	/** Latest edicion-vN.json number, or null. */
	version: number | null;
	updatedAt: string;
	/** Relative to the repository, e.g. proyectos/x/salida/final-v2.mp4 */
	latestVideo: string | null;
	failedStage: string | null;
};

export type MediaFile = {name: string; path: string; kind: 'final' | 'borrador' | 'other'; version: number | null; bytes: number; mtime: string};

export type DiscardedPhrase = {n: number; text: string; from: string; to: string; reason: string};

export type ProposedText = {script: string; discarded: DiscardedPhrase[]; raw: string};

export type LayerKind = 'titular' | 'tarjeta' | 'sticker' | 'insert' | 'zoom' | 'efecto' | 'sfx';

export type Layer = {
	kind: LayerKind;
	id: string;
	/** Human text used by notas-director.json → quitar ("Minutes", "sticker:money"). */
	label: string;
	removeKey: string | null;
	from: number;
	to: number;
	detail: string;
};

/** What the live preview plays: the director's current work (not rendered yet) or a saved edicion-vN.json. */
export type PreviewSource = 'direccion' | `v${number}`;

export type ProjectDetail = ProjectSummary & {
	stages: StageRecord[];
	versions: number[];
	media: MediaFile[];
	proposedText: ProposedText | null;
	approvedText: string | null;
	directionMd: string | null;
	notes: {quitar: string[]; raw: unknown} | null;
	layers: Layer[];
	layersSource: string | null;
	duration: number | null;
	qaReports: {version: number; path: string; sheets: string[]}[];
	/** Newest first: 'direccion' (when base.mp4 and direccion.json exist), then v<latest> … v1. */
	previewSources: PreviewSource[];
};

/** interrupted: the MG-Studio server stopped while the job was queued or running (restored from disk). */
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';

export type JobView = {
	id: string;
	command: string;
	args: string[];
	label: string;
	slug: string | null;
	status: JobStatus;
	exitCode: number | null;
	createdAt: string;
	startedAt: string | null;
	endedAt: string | null;
	/** Last stage line printed by the CLI ("▶ transcripción"). */
	stage: string | null;
	logTail: string[];
	/** Set on the answer to a start request when the same job was already queued or running (nothing new started). */
	duplicate?: boolean;
};

export type Finding = {regla: string; numero?: string; donde: string; detalle: string; seconds: number | null};

export type RuleState = {regla: string; nombre: string; estado: 'PASA' | 'FALLA' | 'N/A'; detalle: string};

export type ValidationResult = {
	version: number;
	ok: boolean;
	findings: Finding[];
	rules: RuleState[];
	warnings: string[];
	error: string | null;
};

export type StyleEntry = {id: string; nombre: string; estado: string; resumen: string | null; active: boolean};

export type CreatorProfile = {
	nombre: string;
	handle: string;
	plataforma: string;
	idioma: string;
	idioma_voz: string | null;
	estilo_activo: string | null;
};
