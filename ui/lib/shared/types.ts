/** Types shared by the server (route handlers) and the client components. */

export type Checkpoint = 'texto' | 'direccion' | 'revision' | 'listo' | null;

export type StageRecord = {etapa: string; inicio: string; duracion_s: number; ok: boolean};

export type ProjectSummary = {
	slug: string;
	checkpoint: Checkpoint;
	/** Latest edit-vN.json number, or null. */
	version: number | null;
	updatedAt: string;
	/** Relative to the repository, e.g. projects/x/output/final-v2.mp4 */
	latestVideo: string | null;
	failedStage: string | null;
	/** Preparation (before the text checkpoint) stopped without an error: the job was cut off, e.g. by a server restart. */
	stalled: boolean;
	/** The raw video the reel was made from (edit.json → crudo): preparation can be started again from it. */
	rawSource: string | null;
};

export type MediaFile = {name: string; path: string; kind: 'final' | 'draft' | 'other'; version: number | null; bytes: number; mtime: string};

export type DiscardedPhrase = {n: number; text: string; from: string; to: string; reason: string};

export type ProposedText = {script: string; discarded: DiscardedPhrase[]; raw: string};

export type LayerKind = 'titular' | 'tarjeta' | 'sticker' | 'insert' | 'zoom' | 'efecto' | 'sfx';

export type Layer = {
	kind: LayerKind;
	id: string;
	/** Human text used by director-notes.json → quitar ("Minutes", "sticker:money"). */
	label: string;
	removeKey: string | null;
	from: number;
	to: number;
	detail: string;
	/** Full text of a card or the headline (the editor shows and changes it). */
	text?: string;
	/** Asset of a sticker or an insert (a forced sticker is found by it). */
	asset?: string;
	/** A sticker's id in its catalog: a forced sticker written with id_catalogo (no asset) is recognised by it. */
	catalog?: string;
	/** A card of a list (grupo): its place depends on the others, so the editor only removes it. */
	inList?: boolean;
	variante?: 'normal' | 'grande' | 'prompt';
};

/** A spoken word on the base timeline (subtitles.json): what a card «from a phrase» is made of. */
export type SpokenWord = {i: number; t: string; d: number; h: number};

/** What the live preview plays: the director's current work (not rendered yet) or a saved edit-vN.json. */
export type PreviewSource = 'direccion' | `v${number}`;

export type ProjectDetail = ProjectSummary & {
	stages: StageRecord[];
	versions: number[];
	/** Word edits in the latest version that a rebuild from the director's notes would drop. */
	wordEdits: {state: 'none' | 'edited' | 'unknown'; edited: number[]; builtFrom: number | null; changes: string[]};
	media: MediaFile[];
	proposedText: ProposedText | null;
	approvedText: string | null;
	/** Every word of the recording in order (transcript.json): where a phrase brought back goes in the script. */
	spoken: string[];
	/** When each of those words starts (s, transcript.json → d; NaN when unknown): which take of a repeated phrase it was. */
	spokenStarts: number[];
	/** What whisper wrote for each of those words before the dictionary's corrections (t_whisper; '' when it did not change). */
	spokenHeard: string[];
	/**
	 * The version a word edit (/adjust) changes: the latest one, unless the text was approved again after it (it is on an
	 * archived base: the edit then goes to the director's notes, null). null too before the first version.
	 */
	wordEditTarget: number | null;
	/** Versions made on a base that was later rebuilt (another text): they keep it in bases/bN («до правки текста»). */
	versionBases: Record<string, {archive: string; date: string | null}>;
	directionMd: string | null;
	notes: {quitar: string[]; raw: unknown} | null;
	layers: Layer[];
	layersSource: string | null;
	duration: number | null;
	/** Words of subtitles.json, by time (empty before the subtitles stage). */
	words: SpokenWord[];
	qaReports: {version: number; path: string; sheets: string[]}[];
	/** Newest first: 'direccion' (when base.mp4 and direction.json exist), then v<latest> … v1. */
	previewSources: PreviewSource[];
	/** What the CLI wrote to failures.log about the last failed stage, oldest first. */
	failureMessages: string[];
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
	/** The job this one waits for: it starts only after that one ends well. */
	after?: string | null;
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
	/** creator.json → transcripcion: where speech is recognised (tools/transcribe.ts). */
	transcripcion: SpeechSettings;
};

export type SpeechEngine = 'local' | 'grok' | 'groq';
export type SpeechSettings = {motor: SpeechEngine; modelo_local: 'large-v3' | 'small'; tope_usd: number | null};
