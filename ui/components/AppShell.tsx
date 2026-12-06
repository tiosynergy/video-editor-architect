'use client';

import {Header, HeaderGlobalAction, HeaderGlobalBar, HeaderMenuButton, HeaderName, HeaderPanel, SideNav, SideNavItems, SideNavLink, SkipToContent} from '@carbon/react';
import {Add, ColorPalette, Settings, Task, TrashCan, VideoChat} from '@carbon/icons-react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useState, type ReactNode} from 'react';
import {JobLogModal, JobsList} from './JobsPanel';
import {JobsProvider, useJobs} from './JobsProvider';

const NAV = [
	{href: '/', label: 'Рилсы', icon: VideoChat},
	{href: '/new', label: 'Новый рилс', icon: Add},
	{href: '/styles', label: 'Стили', icon: ColorPalette},
	{href: '/trash', label: 'Корзина', icon: TrashCan},
	{href: '/settings', label: 'Настройки', icon: Settings},
];

function Shell({children}: {children: ReactNode}) {
	const pathname = usePathname();
	const [navOpen, setNavOpen] = useState(false);
	const {jobs, panelOpen, setPanelOpen} = useJobs();
	const active = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
	const isActive = (href: string) => (href === '/' ? pathname === '/' || pathname.startsWith('/reel') : pathname.startsWith(href));

	return (
		<>
			<Header aria-label="MG-Studio">
				<SkipToContent />
				<HeaderMenuButton aria-label={navOpen ? 'Закрыть меню' : 'Открыть меню'} onClick={() => setNavOpen((v) => !v)} isActive={navOpen} isCollapsible />
				<HeaderName as={Link} href="/" prefix="">
					MG-Studio
				</HeaderName>
				<HeaderGlobalBar>
					<HeaderGlobalAction aria-label={active ? `Задачи: ${active} активных` : 'Задачи'} isActive={panelOpen} onClick={() => setPanelOpen(!panelOpen)} tooltipAlignment="end">
						<span style={{position: 'relative', display: 'inline-flex'}}>
							<Task size={20} />
							{active > 0 ? (
								<span aria-hidden style={{position: 'absolute', top: -6, right: -10, background: 'var(--cds-support-info)', color: '#fff', borderRadius: 8, fontSize: 10, padding: '0 5px', lineHeight: '14px'}}>
									{active}
								</span>
							) : null}
						</span>
					</HeaderGlobalAction>
				</HeaderGlobalBar>
				<HeaderPanel expanded={panelOpen} aria-label="Задачи">
					<div className="rf-jobs-panel">
						<h4 style={{margin: 0}}>Задачи</h4>
						<JobsList />
					</div>
				</HeaderPanel>
				<SideNav aria-label="Навигация" expanded={navOpen} isPersistent onSideNavBlur={() => setNavOpen(false)} href="#main-content">
					<SideNavItems>
						{NAV.map((n) => (
							<SideNavLink key={n.href} as={Link} href={n.href} renderIcon={n.icon} isActive={isActive(n.href)}>
								{n.label}
							</SideNavLink>
						))}
					</SideNavItems>
				</SideNav>
			</Header>
			<main id="main-content" className="rf-content">
				{children}
			</main>
			<JobLogModal />
		</>
	);
}

export function AppShell({children}: {children: ReactNode}) {
	return (
		<JobsProvider>
			<Shell>{children}</Shell>
		</JobsProvider>
	);
}
