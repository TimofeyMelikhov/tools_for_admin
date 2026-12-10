import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { GroupManagementErrors } from './GroupManagementErrors'

it('показывает итог частичной операции и причину для каждого сотрудника', () => {
	render(<GroupManagementErrors data={{
		success: false,
		code: 101,
		message: 'Перемещено сотрудников — 1. Подробности по остальным сотрудникам указаны ниже.',
		counterPersons: 1,
		personIssues: [
			{ id: '12', fullname: 'Первый сотрудник', reason: 'В исходной группе нет отдельной записи сотрудника' }
		],
		unchangedPersons: [
			{ id: '13', fullname: 'Второй сотрудник', reason: 'Уже в целевой группе' }
		]
	}} />)

	expect(screen.getByRole('alert')).toHaveTextContent('Перемещено сотрудников — 1.')
	expect(screen.getByRole('cell', { name: 'Первый сотрудник' })).toBeInTheDocument()
	expect(screen.getByRole('cell', { name: 'В исходной группе нет отдельной записи сотрудника' })).toBeInTheDocument()
	expect(screen.getByRole('cell', { name: 'Уже в целевой группе' })).toBeInTheDocument()
})
