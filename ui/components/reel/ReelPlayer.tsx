'use client';

import {Player, type PlayerRef} from '@remotion/player';
import {useEffect, useRef, type ComponentType} from 'react';
// The real composition of the editor (../src): the preview draws exactly what the render will draw.
import {Reel} from '../../../src/reel/Reel';

// staticFile('p/<slug>/base.mp4') → /api/static/p/<slug>/base.mp4 (app/api/static, same folders as Remotion's public/).
if (typeof window !== 'undefined') window.remotion_staticBase = '/api/static';

const FPS = 30;

type Props = {
	/** edit-vN.json (or what build-edl would assemble now). */
	edl: {duracion_s: number; lienzo?: {w?: number; h?: number; fps?: number}} & Record<string, unknown>;
	onTime?: (seconds: number) => void;
	onError?: (message: string) => void;
	/** A new object (new `n`) moves the playhead there and pauses. */
	seek?: {seconds: number; n: number} | null;
};

export default function ReelPlayer({edl, onTime, onError, seek}: Props) {
	const player = useRef<PlayerRef>(null);
	const fps = edl.lienzo?.fps ?? FPS;

	useEffect(() => {
		if (!seek) return;
		player.current?.pause();
		player.current?.seekTo(Math.max(0, Math.round(seek.seconds * fps)));
	}, [seek, fps]);

	useEffect(() => {
		const p = player.current;
		if (!p) return;
		const onFrame = (e: {detail: {frame: number}}) => onTime?.(e.detail.frame / fps);
		const onErr = (e: {detail: {error: Error}}) => onError?.(e.detail.error.message);
		p.addEventListener('frameupdate', onFrame);
		p.addEventListener('error', onErr);
		return () => {
			p.removeEventListener('frameupdate', onFrame);
			p.removeEventListener('error', onErr);
		};
	}, [fps, onTime, onError, edl]);

	return (
		<Player
			ref={player}
			component={Reel as unknown as ComponentType<Record<string, unknown>>}
			inputProps={edl}
			durationInFrames={Math.max(1, Math.round(edl.duracion_s * fps))}
			fps={fps}
			compositionWidth={edl.lienzo?.w ?? 1440}
			compositionHeight={edl.lienzo?.h ?? 2560}
			controls
			showVolumeControls
			allowFullscreen
			clickToPlay
			acknowledgeRemotionLicense
			style={{width: '100%', height: '100%'}}
			errorFallback={({error}) => (
				<div style={{color: '#fff', padding: '1rem', fontSize: '0.875rem'}}>
					Превью упало: {error.message}
				</div>
			)}
		/>
	);
}
