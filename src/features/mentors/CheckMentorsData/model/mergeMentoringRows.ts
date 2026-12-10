import type { ExcelRow } from '@/shared/lib/excel'

import type { MentorsCheckDataResponse } from './mentorCheckData.types'

export function mergeMentoringRows(sourceRows: ExcelRow[], result: MentorsCheckDataResponse): ExcelRow[] {
	const byRow = new Map(result.rows?.map(row => [row.rowIndex, row]))
	const notFound = new Set(result.notFoundPersons?.map(row => row.excelRowNumber))
	const ambiguous = new Set(result.dublicatePersons?.map(row => row.excelRowNumber))

	return sourceRows.map((row, index) => {
		const match = byRow.get(index)
		const excelRowNumber = row.excelRowNumber ?? match?.excelRowNumber ?? index + 2
		let checkStatus = 'Не проверено'
		if (match) checkStatus = 'Найден'
		else if (notFound.has(excelRowNumber)) checkStatus = 'Не найден'
		else if (ambiguous.has(excelRowNumber)) checkStatus = 'Несколько совпадений'

		return {
			...row,
			excelRowNumber,
			checkStatus,
			mentor_award_chick: match?.mentor_award_chick ?? '',
			mentor_award_owl: match?.mentor_award_owl ?? '',
			selection_procedure: match?.selection_procedure ?? ''
		}
	})
}
