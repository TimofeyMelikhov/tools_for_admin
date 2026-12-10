import { describe, expect, it } from 'vitest'

import { getMentorOperationFeedback } from '../../model/mentorOperationResult'
import { mergeMentoringRows } from './mergeMentoringRows'

describe('результат проверки данных наставников', () => {
	it('привязывает данные к исходной строке и сохраняет причины для остальных строк', () => {
		const sourceRows = [
			{ excelRowNumber: 12, mentor: 'Иванов И. И.', mentor_position_name: 'Инженер' },
			{ excelRowNumber: 18, mentor: 'Иванов И. И.', mentor_position_name: 'Другая должность' },
			{ excelRowNumber: 24, mentor: 'Иванов И. И.', mentor_position_name: 'Ведущий инженер' },
			{ excelRowNumber: 30, mentor: 'Иванов И. И.', mentor_position_name: 'Инженер' }
		]

		const result = mergeMentoringRows(sourceRows, {
			rows: [{ rowIndex: 0, excelRowNumber: 12, mentor_award_owl: '10.12.2026' }],
			notFoundPersons: [sourceRows[1]],
			dublicatePersons: [sourceRows[2], sourceRows[2]]
		})

		expect(result.map(row => [row.excelRowNumber, row.checkStatus, row.mentor_award_owl])).toEqual([
			[12, 'Найден', '10.12.2026'],
			[18, 'Не найден', ''],
			[24, 'Несколько совпадений', ''],
			[30, 'Не проверено', '']
		])
	})

	it('отдельно считает подтверждённые обновления, неизменённые и проблемные строки', () => {
		const feedback = getMentorOperationFeedback({
			totalRows: 5,
			counterPersons: 2,
			unchangedPersons: [{ excelRowNumber: 9 }],
			failedPersons: [{ excelRowNumber: 12 }],
			dublicatePersons: [{ excelRowNumber: 21, id: '1' }, { excelRowNumber: 21, id: '2' }]
		}, 'Обновлено строк')

		expect(feedback).toEqual({
			variant: 'warning',
			message: 'Обновлено строк: 2 из 5. Без изменений: 1. Несколько совпадений: 1. Требуют проверки: 1.'
		})
	})
})
