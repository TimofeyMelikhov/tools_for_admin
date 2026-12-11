import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import type { ReleaseRecord, ReleaseTarget } from '../model/types'
import { ReleaseRegistry } from './ReleaseRegistry'

const project: ReleaseTarget = { kind: 'web_project', target_code: 'my_project' }
const library: ReleaseTarget = { ...project, kind: 'library' }

afterEach(cleanup)

it('показывает откат только доступного выпуска и ждёт подтверждения', async () => {
	const old: ReleaseRecord = {
		release_id: '1_2',
		entry_type: 'release',
		...project,
		is_current: false,
		can_rollback: true
	}
	const releases = [
		{ ...old, release_id: '3_4', is_current: true, can_rollback: false },
		old,
		{ ...old, release_id: '5_6', artifact_status: 'deleted', can_rollback: false }
	]
	const rollback = vi.fn()
	const user = userEvent.setup()
	render(<ReleaseRegistry
		targets={[project]}
		target={project}
		onTargetChange={vi.fn()}
		releases={releases}
		loading={false}
		busy={false}
		error={null}
		onRefresh={vi.fn()}
		onRollback={rollback}
	/>)

	expect(screen.getByText('Активен')).toBeInTheDocument()
	expect(screen.getByText('Архив очищен')).toBeInTheDocument()
	await user.click(screen.getByRole('button', { name: 'Откатить на этот выпуск' }))
	const dialog = await screen.findByRole('dialog')
	expect(rollback).not.toHaveBeenCalled()
	expect(within(dialog).getByText(/Восстановить выпуск 1_2/)).toBeInTheDocument()

	await user.click(within(dialog).getByRole('button', { name: 'Подтвердить откат' }))
	expect(rollback).toHaveBeenCalledExactlyOnceWith('1_2')
})

it('различает одноимённые веб-проект и библиотеку в списке целей', async () => {
	const user = userEvent.setup()
	const changeTarget = vi.fn()
	render(<ReleaseRegistry
		targets={[project, library]}
		target={null}
		onTargetChange={changeTarget}
		releases={[]}
		loading={false}
		busy={false}
		error={null}
		onRefresh={vi.fn()}
		onRollback={vi.fn()}
	/>)

	await user.click(screen.getByRole('combobox', { name: 'Проект или библиотека' }))
	expect(screen.getByText('Веб-проекты')).toBeInTheDocument()
	expect(screen.getByText('Библиотеки')).toBeInTheDocument()
	const options = await screen.findAllByRole('option', { name: 'my_project' })
	expect(options).toHaveLength(2)
	await user.click(options[1])
	expect(changeTarget).toHaveBeenCalledExactlyOnceWith(library)
})

it('сочетает фильтр доступности отката с поиском по описанию и номеру выпуска', async () => {
	const user = userEvent.setup()
	const base: ReleaseRecord = {
		...project,
		release_id: '1_2',
		entry_type: 'release',
		is_current: false,
		can_rollback: true,
		comment: 'Исправлен отчёт'
	}
	const releases = [
		{ ...base, release_id: '3_4', is_current: true, can_rollback: false },
		base,
		{ ...base, release_id: '5_6', artifact_status: 'deleted', can_rollback: false }
	]
	render(<ReleaseRegistry
		targets={[project]}
		target={project}
		onTargetChange={vi.fn()}
		releases={releases}
		loading={false}
		busy={false}
		error={null}
		onRefresh={vi.fn()}
		onRollback={vi.fn()}
	/>)

	await user.click(screen.getByRole('combobox', { name: 'Статус выпуска' }))
	await user.click(screen.getByRole('option', { name: 'Доступен для отката' }))
	const search = screen.getByRole('textbox', { name: 'Поиск по выпускам' })
	await user.type(search, 'ОТЧЁТ')
	expect(screen.getByText('Выпуск 1_2')).toBeInTheDocument()
	expect(screen.getByText('Найдено 1 из 3')).toBeInTheDocument()
	expect(screen.queryByText('Выпуск 3_4')).not.toBeInTheDocument()

	await user.clear(search)
	await user.type(search, '5_6')
	expect(screen.getByText('По этим условиям выпуски не найдены.')).toBeInTheDocument()
	await user.click(screen.getByRole('combobox', { name: 'Статус выпуска' }))
	await user.click(screen.getByRole('option', { name: 'Архив очищен' }))
	expect(screen.getByText('Выпуск 5_6')).toBeInTheDocument()
	expect(screen.queryByRole('button', { name: 'Откатить на этот выпуск' })).not.toBeInTheDocument()
})
