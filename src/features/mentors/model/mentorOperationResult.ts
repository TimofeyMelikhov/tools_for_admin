import type { ApiResult, ExcelRetryResult } from '@/shared/api/types'
import type { ExcelRow } from '@/shared/lib/excel'

export type MentorOperationResult = ApiResult<{
	totalRows?: number
	counterPersons?: number
	notFoundPersons?: ExcelRow[]
	dublicatePersons?: ExcelRow[]
	unchangedPersons?: ExcelRow[]
	failedPersons?: ExcelRow[]
}> & ExcelRetryResult

export function getMentorOperationFeedback(result: MentorOperationResult, completedLabel: string) {
	const notFound = result.notFoundPersons?.length ?? 0
	const ambiguous = new Set(result.dublicatePersons?.map(row => row.excelRowNumber)).size
	const unchanged = result.unchangedPersons?.length ?? 0
	const failed = result.failedPersons?.length ?? 0
	const completed = result.counterPersons ?? 0
	const total = result.totalRows ?? result.retry?.totalRows
	const count = total === undefined ? completed : `${completed} из ${total}`
	const messages = [`${completedLabel}: ${count}.`]

	if (unchanged) messages.push(`Без изменений: ${unchanged}.`)
	if (notFound) messages.push(`Сотрудник не найден: ${notFound}.`)
	if (ambiguous) messages.push(`Несколько совпадений: ${ambiguous}.`)
	if (failed) messages.push(`Требуют проверки: ${failed}.`)
	if (result.retry) messages.push('Строки для повторной загрузки указаны ниже.')

	return {
		message: messages.join(' '),
		variant: notFound || ambiguous || failed || result.retry ? 'warning' as const : 'success' as const
	}
}
