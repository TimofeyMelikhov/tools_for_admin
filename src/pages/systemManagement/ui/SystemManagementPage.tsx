import { Outlet, useMatch } from 'react-router-dom'

import { SYSTEM_MANAGEMENT_ROUTE } from '@/shared/config'
import { ActionChooser, type ActionNavItem } from '@/shared/ui/actionChooser'

const systemActions: ActionNavItem[] = [
	{
		title: 'Консоль релизов',
		description: 'Публикация веб-проектов и библиотек, история выпусков и откат.',
		to: 'releases'
	}
]

export function SystemManagementPage() {
	const isRoot = useMatch(SYSTEM_MANAGEMENT_ROUTE) !== null

	return (
		<div style={{ padding: 16, display: 'grid', gap: 16, minWidth: 0 }}>
			<h1 style={{ margin: 0 }}>Управление системой</h1>

			{isRoot ? (
				<ActionChooser items={systemActions} />
			) : (
				<div
					style={{
						border: '1px solid #eee',
						borderRadius: 12,
						padding: 16,
						minWidth: 0,
						width: '100%'
					}}
				>
					<Outlet />
				</div>
			)}
		</div>
	)
}
