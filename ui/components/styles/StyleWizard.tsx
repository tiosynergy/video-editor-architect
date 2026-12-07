'use client';

import {
	Button,
	Checkbox,
	InlineNotification,
	NumberInput,
	ProgressIndicator,
	ProgressStep,
	RadioButton,
	RadioButtonGroup,
	Select,
	SelectItem,
	Slider,
	TextArea,
	TextInput,
	Toggle,
} from '@carbon/react';
import {useEffect, useMemo, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {styleIdFrom} from '@/lib/shared/slug';
import {styleName} from '@/lib/shared/style-labels';
import {CORRECTION_LEVELS, CORRECTION_TEXT, DEFAULT_FORM, NO_VA_OPTIONS, lines, validateStyleForm, type CorrectionLevel, type StyleForm} from '@/lib/shared/style';
import type {StyleEntry} from '@/lib/shared/types';

const STEPS = [
	{label: 'Основа', hint: 'название и с чего начать'},
	{label: 'Референсы', hint: 'на кого равняемся'},
	{label: 'Темп', hint: 'скорость и паузы'},
	{label: 'Звук и картинка', hint: 'голос, свет, шум, тряска'},
	{label: 'Текст и слои', hint: 'субтитры, карточки, зумы'},
	{label: 'Проверка', hint: 'сохранить'},
];

const CORRECTIONS: Array<{key: 'corr_voz' | 'corr_imagen' | 'corr_ruido' | 'corr_estab'; label: string; help: string}> = [
	{key: 'corr_voz', label: 'Улучшение голоса', help: 'Срез гула, шумодав, мягкие «с/ш», ровная громкость фраз'},
	{key: 'corr_imagen', label: 'Авто-свет и цвет', help: 'Чёрные и белые точки, экспозиция лица, тёплый или холодный оттенок лампы'},
	{key: 'corr_ruido', label: 'Шум картинки и резкость', help: 'Убирает зерно в тёмной комнате и возвращает резкость после кадрирования'},
	{key: 'corr_estab', label: 'Стабилизация', help: 'Сначала измеряет тряску: со штатива ничего не меняется, с рук картинка успокаивается и чуть приближается'},
];

const NO_VA_TEXT: Record<string, string> = {
	stickers: 'Стикеры',
	memes: 'Мемы',
	'zooms de edición': 'Зумы монтажа',
	'motion graphics': 'Моушн-графика',
	'emoji en tarjetas': 'Эмодзи в карточках',
	'música de fondo': 'Фоновая музыка',
};

type Props = {
	/** Editing an existing style when set; creating a new one otherwise. */
	initial?: StyleForm;
	styles: StyleEntry[];
};

export function StyleWizard({initial, styles}: Props) {
	const creating = !initial;
	const [f, setF] = useState<StyleForm>(initial ?? DEFAULT_FORM);
	const [step, setStep] = useState(0);
	const [idTouched, setIdTouched] = useState(!creating);
	const [perfiles, setPerfiles] = useState((initial?.perfiles ?? []).join('\n'));
	const [reels, setReels] = useState((initial?.reels ?? []).join('\n'));
	const [activate, setActivate] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState<string | null>(null);

	const set = <K extends keyof StyleForm>(k: K, v: StyleForm[K]) => setF((s) => ({...s, [k]: v}));

	useEffect(() => {
		if (creating && !idTouched) setF((s) => ({...s, id: styleIdFrom(s.nombre)}));
	}, [f.nombre, creating, idTouched]);

	const form: StyleForm = useMemo(() => ({...f, perfiles: lines(perfiles), reels: lines(reels)}), [f, perfiles, reels]);
	const errors = validateStyleForm(form, creating);
	const idTaken = creating && styles.some((s) => s.id === form.id);
	const step0ok = form.nombre.trim().length > 0 && (!creating || (form.id.length > 0 && !idTaken));

	async function save() {
		setSaving(true);
		setError(null);
		try {
			if (creating) {
				await api('/api/styles', {method: 'POST', body: JSON.stringify(form)});
				if (activate) await api('/api/creator', {method: 'PUT', body: JSON.stringify({estilo_activo: form.id})});
			} else {
				await api(`/api/styles/${form.id}`, {method: 'PUT', body: JSON.stringify(form)});
			}
			setSaved(form.id);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setSaving(false);
		}
	}

	if (saved) {
		return (
			<div className="rf-stack" style={{maxWidth: '48rem'}}>
				<InlineNotification
					kind="success"
					hideCloseButton
					title={creating ? `Стиль «${form.nombre}» создан` : `Стиль «${form.nombre}» сохранён`}
					subtitle={creating ? 'Он в статусе «на пробе». Смонтируй с ним рилс, поправь числа и утверди его на странице «Стили».' : 'Новые числа применятся к следующему запуску режиссёра.'}
				/>
				<div className="rf-row">
					<Button href="/new">Попробовать на новом рилсе</Button>
					<Button kind="secondary" href="/styles">
						К стилям
					</Button>
				</div>
			</div>
		);
	}

	const pct = (v: number) => `${Math.round(v * 100)}%`;

	return (
		<div className="rf-stack" style={{maxWidth: '56rem'}}>
			<ProgressIndicator currentIndex={step} spaceEqually onChange={(i: number) => (i < step || step0ok ? setStep(i) : undefined)}>
				{STEPS.map((s, i) => (
					<ProgressStep key={s.label} label={s.label} secondaryLabel={s.hint} complete={i < step} current={i === step} />
				))}
			</ProgressIndicator>

			<section className="rf-panel rf-stack">
				{step === 0 ? (
					<>
						<TextInput id="st-nombre" labelText="Название стиля" placeholder="Например: Динамичный с карточками" value={f.nombre} onChange={(e) => set('nombre', e.target.value)} maxLength={80} />
						<TextInput
							id="st-id"
							labelText="Папка (id)"
							helperText={creating ? `style/styles/${form.id || '…'}/ — латиница, цифры и дефисы` : 'id существующего стиля не меняется'}
							value={f.id}
							disabled={!creating}
							invalid={idTaken}
							invalidText="Такой стиль уже есть"
							onChange={(e) => {
								setIdTouched(true);
								set('id', e.target.value.toLowerCase());
							}}
						/>
						<TextArea id="st-resumen" labelText="Коротко, чем он отличается" rows={2} maxCount={400} enableCounter value={f.resumen} onChange={(e) => set('resumen', e.target.value)} />
						{creating ? (
							<Select id="st-base" labelText="Начать с" helperText="Числа возьмутся из выбранного стиля, дальше их можно поменять" value={f.base} onChange={(e) => set('base', e.target.value)}>
								{styles
									.filter((s) => s.estado !== 'descartado')
									.map((s) => (
										<SelectItem key={s.id} value={s.id} text={`${styleName(s)} (${s.id})`} />
									))}
								<SelectItem value="_template" text="Пустой шаблон" />
							</Select>
						) : null}
					</>
				) : null}

				{step === 1 ? (
					<>
						<RadioButtonGroup legendText="Откуда учимся" name="st-origen" valueSelected={f.origen} onChange={(v) => set('origen', v as StyleForm['origen'])}>
							<RadioButton id="st-origen-ref" labelText="У авторов, которые мне нравятся" value="referencias" />
							<RadioButton id="st-origen-prop" labelText="У моих опубликованных рилсов" value="propios" />
						</RadioButtonGroup>
						<TextArea id="st-perfiles" labelText="Профили-референсы" helperText="По одному на строку: @ник или ссылка на профиль" rows={3} value={perfiles} onChange={(e) => setPerfiles(e.target.value)} />
						<TextArea id="st-reels" labelText="Конкретные рилсы" helperText="По одной ссылке на строку" rows={3} value={reels} onChange={(e) => setReels(e.target.value)} />
						<TextArea id="st-gusta" labelText="Что нравится" helperText="Своими словами: Claude прочитает это при обучении стиля" rows={3} value={f.lo_que_le_gusta} onChange={(e) => set('lo_que_le_gusta', e.target.value)} />
						<TextArea id="st-no" labelText="Что не нравится" rows={2} value={f.lo_que_no} onChange={(e) => set('lo_que_no', e.target.value)} />
						<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
							Разбор этих рилсов (замеры, обучение) запускается в Claude Code: <code>/train-style</code> или <code>/learn-style</code>. Платные шаги там показывают цену до запуска.
						</p>
					</>
				) : null}

				{step === 2 ? (
					<>
						<Slider id="st-vel" labelText="Скорость речи" min={0.8} max={1.5} step={0.05} value={f.velocidad} onChange={({value}) => set('velocidad', value)} formatLabel={(v) => `×${v}`} />
						<Slider id="st-hueco" labelText="Вырезать паузы длиннее, сек" min={0.1} max={1} step={0.05} value={f.hueco_minimo_s} onChange={({value}) => set('hueco_minimo_s', value)} />
						<Slider id="st-sueltos" labelText="Убирать короткие обрывки звука до, сек (0 — не убирать)" min={0} max={2} step={0.1} value={f.quitar_sueltos_s} onChange={({value}) => set('quitar_sueltos_s', value)} />
						<Toggle id="st-rep" labelText="Повторы и оговорки" labelA="оставлять" labelB="вырезать" toggled={f.quitar_repeticiones} onToggle={(v) => set('quitar_repeticiones', v)} />
					</>
				) : null}

				{step === 3 ? (
					<>
						<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
							Коррекции применяются при сборке базы ролика, до субтитров и слоёв. Свет и цвет подстраиваются под каждый исходник по замеру; тон кожи защищён: тёплый оттенок лица не «отбеливается».
						</p>
						{CORRECTIONS.map((c) => (
							<Select key={c.key} id={`st-${c.key}`} labelText={c.label} helperText={c.help} value={f[c.key]} onChange={(e) => set(c.key, e.target.value as CorrectionLevel)}>
								{CORRECTION_LEVELS.map((l) => (
									<SelectItem key={l} value={l} text={CORRECTION_TEXT[l]} />
								))}
							</Select>
						))}
					</>
				) : null}

				{step === 4 ? (
					<>
						<div className="rf-row" style={{alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap'}}>
							<NumberInput id="st-smin" label="Слов в субтитре: от" min={1} max={8} value={f.subs_min} onChange={(_e, {value}) => set('subs_min', Number(value))} />
							<NumberInput id="st-smax" label="до" min={1} max={8} value={f.subs_max} onChange={(_e, {value}) => set('subs_max', Number(value))} />
							<TextInput id="st-color" type="color" labelText="Цвет" value={f.subs_color} onChange={(e) => set('subs_color', e.target.value)} style={{width: '4rem', padding: 0}} />
							<TextInput id="st-borde" type="color" labelText="Обводка" value={f.subs_borde} onChange={(e) => set('subs_borde', e.target.value)} style={{width: '4rem', padding: 0}} />
							<div className="rf-sub-sample" style={{color: f.subs_color, ['--rf-sub-stroke' as string]: f.subs_borde}}>
								{['Так', 'выглядит', 'субтитр', 'в', 'рилсе'].slice(0, Math.max(1, Math.min(5, f.subs_max))).join(' ')}
							</div>
						</div>
						<Slider id="st-tarj" labelText="Карточек с ключевыми словами в минуту" min={0} max={30} step={1} value={f.tarjetas_por_min} onChange={({value}) => set('tarjetas_por_min', value)} />
						<Slider id="st-emoji" labelText="Доля карточек с эмодзи" min={0} max={1} step={0.1} value={f.tarjetas_con_emoji} formatLabel={pct} onChange={({value}) => set('tarjetas_con_emoji', value)} />
						<Toggle id="st-prompt" labelText="Промпты, которые я диктую, печатаются на экране" labelA="нет" labelB="да" toggled={f.prompt_tecleado} onToggle={(v) => set('prompt_tecleado', v)} />
						<Slider id="st-stick" labelText="Стикеров в минуту" min={0} max={20} step={1} value={f.stickers_por_min} onChange={({value}) => set('stickers_por_min', value)} />
						<Slider id="st-zoom" labelText="Зумов (punch-in) в минуту" min={0} max={20} step={1} value={f.zooms_por_min} onChange={({value}) => set('zooms_por_min', value)} />
						{f.zooms_por_min > 0 ? (
							<div className="rf-row" style={{gap: '2rem', alignItems: 'flex-end', flexWrap: 'wrap'}}>
								<Slider id="st-zesc" labelText="Сила зума" min={1.05} max={1.5} step={0.05} value={f.zoom_escala} formatLabel={(v) => `×${v}`} onChange={({value}) => set('zoom_escala', value)} />
								<RadioButtonGroup legendText="Переход" name="st-ztr" valueSelected={f.zoom_transicion} onChange={(v) => set('zoom_transicion', v as StyleForm['zoom_transicion'])}>
									<RadioButton id="st-ztr-s" labelText="плавный" value="suave" />
									<RadioButton id="st-ztr-c" labelText="резкий" value="corte" />
								</RadioButtonGroup>
							</div>
						) : null}
						<Toggle id="st-cara" labelText="Слоям можно закрывать лицо" labelA="нет" labelB="да" toggled={f.puede_tapar_cara} onToggle={(v) => set('puede_tapar_cara', v)} />
						<fieldset className="cds--fieldset">
							<legend className="cds--label">Чего в этом стиле не бывает</legend>
							{NO_VA_OPTIONS.map((o) => (
								<Checkbox key={o} id={`st-nova-${o}`} labelText={NO_VA_TEXT[o] ?? o} checked={f.no_va.includes(o)} onChange={(_e, {checked}) => set('no_va', checked ? [...f.no_va, o] : f.no_va.filter((x) => x !== o))} />
							))}
						</fieldset>
					</>
				) : null}

				{step === 5 ? (
					<>
						<h3>{form.nombre || 'Без названия'}</h3>
						<dl className="rf-summary">
							<dt>Папка</dt>
							<dd>style/styles/{form.id}/</dd>
							{creating ? (
								<>
									<dt>Основа</dt>
									<dd>{form.base === '_template' ? 'пустой шаблон' : form.base}</dd>
								</>
							) : null}
							<dt>Референсы</dt>
							<dd>{form.perfiles.length + form.reels.length > 0 ? `${form.perfiles.length} профилей, ${form.reels.length} рилсов` : 'не указаны'}</dd>
							<dt>Темп</dt>
							<dd>
								×{form.velocidad}, паузы длиннее {form.hueco_minimo_s} с вырезаются{form.quitar_repeticiones ? ', повторы вырезаются' : ''}
							</dd>
							<dt>Субтитры</dt>
							<dd>
								{form.subs_min}–{form.subs_max} слова, {form.subs_color} с обводкой {form.subs_borde}
							</dd>
							<dt>Слои в минуту</dt>
							<dd>
								карточки {form.tarjetas_por_min}, стикеры {form.stickers_por_min}, зумы {form.zooms_por_min}
							</dd>
							<dt>Коррекция</dt>
							<dd>
								голос {CORRECTION_TEXT[form.corr_voz]}, свет и цвет {CORRECTION_TEXT[form.corr_imagen]}, шум и резкость {CORRECTION_TEXT[form.corr_ruido]}, стабилизация {CORRECTION_TEXT[form.corr_estab]}
							</dd>
							<dt>Не бывает</dt>
							<dd>{form.no_va.length ? form.no_va.map((x) => NO_VA_TEXT[x] ?? x).join(', ') : '—'}</dd>
						</dl>
						{creating ? <Checkbox id="st-activate" labelText="Сделать активным (новые рилсы пойдут с ним)" checked={activate} onChange={(_e, {checked}) => setActivate(checked)} /> : null}
						{errors.length ? <InlineNotification kind="error" lowContrast hideCloseButton title="Поправь перед сохранением" subtitle={errors.join('; ')} /> : null}
						<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
							Сохранение пишет profile.json, sources.json и строку в историю profile.md. Раздел «motor» читает режиссёр при следующем запуске.
						</p>
					</>
				) : null}
			</section>

			{error ? <InlineNotification kind="error" title="Не сохранилось" subtitle={error} onClose={() => setError(null)} /> : null}

			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<Button kind="ghost" href="/styles">
					Отмена
				</Button>
				<div className="rf-row">
					{step > 0 ? (
						<Button kind="secondary" onClick={() => setStep(step - 1)}>
							Назад
						</Button>
					) : null}
					{step < STEPS.length - 1 ? (
						<Button disabled={step === 0 && !step0ok} onClick={() => setStep(step + 1)}>
							Далее
						</Button>
					) : (
						<Button disabled={saving || errors.length > 0} onClick={() => void save()}>
							{saving ? 'Сохраняю…' : creating ? 'Создать стиль' : 'Сохранить'}
						</Button>
					)}
				</div>
			</div>
		</div>
	);
}
