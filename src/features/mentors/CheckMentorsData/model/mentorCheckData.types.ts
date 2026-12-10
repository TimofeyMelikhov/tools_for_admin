import type { ExcelRow } from '@/shared/lib/excel'

import type { MentorOperationResult } from '../../model/mentorOperationResult'

export type MentorCheckExcelRow = ExcelRow

export type MentorCheckResultRow = ExcelRow & {
	rowIndex: number
	excelRowNumber: number
	mentor_award_chick?: string
	mentor_award_owl?: string
	selection_procedure?: string
}

export type MentorsCheckDataResponse = MentorOperationResult & {
	rows?: MentorCheckResultRow[]
}
