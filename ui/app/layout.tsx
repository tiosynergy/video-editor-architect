import type {Metadata} from 'next';
import {IBM_Plex_Mono, IBM_Plex_Sans} from 'next/font/google';
import type {ReactNode} from 'react';
import {AppShell} from '@/components/AppShell';
import '@carbon/styles/css/styles.min.css';
import './globals.css';

const sans = IBM_Plex_Sans({subsets: ['latin', 'cyrillic', 'cyrillic-ext'], weight: ['400', '600'], variable: '--rf-font', display: 'swap'});
const mono = IBM_Plex_Mono({subsets: ['latin', 'cyrillic'], weight: ['400'], variable: '--rf-mono', display: 'swap'});

export const metadata: Metadata = {
	title: 'RadFlow Studio',
	description: 'Локальный интерфейс video-editor-architect: от сырого видео до готового рилса',
};

export default function RootLayout({children}: {children: ReactNode}) {
	return (
		<html lang="ru" className={`cds--g100 ${sans.variable} ${mono.variable}`}>
			<body>
				<AppShell>{children}</AppShell>
			</body>
		</html>
	);
}
