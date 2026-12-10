import type { Person } from '@/entities/person'

import type { ApiResult, ExcelRetryResult } from '@/shared/api/types'
import type { ExcelRow } from '@/shared/lib/excel'

export type AssignAdaptationRequest = {
	excelObj: ExcelRow[]
	startDate: string | null
}

export type AdaptationOutcome = {
	personId: string
	fullname: string
	excelRowNumber: number
	adaptationId: string
	status: 'assigned' | 'partial' | 'skipped' | 'failed'
	reason: string
	issues: string[]
}

export type AssignAdaptationResponse = ApiResult<{
	startDate?: string
	outcomes?: AdaptationOutcome[]
	countCreateAdapt: number
	notFoundPersons: ExcelRow[]
	dublicatePersons: (Person & { excelRowNumber: number })[]
	haveAProgramm: string[]
	notFoundProgramm: string[]
	haventPosDate: string[]
}> & ExcelRetryResult
