import type { ExcelFlowFeedback } from '@/shared/ui/excelFlow/ExcelFlow.types'

import type { AssignAdaptationResponse } from './types'

export function getAdaptationFeedback(result: AssignAdaptationResponse): ExcelFlowFeedback {
	if (result.success === false) {
		return { variant: 'error', message: result.message || 'Не удалось назначить адаптацию.' }
	}

	const counts = { assigned: 0, partial: 0, skipped: 0, failed: 0 }
	for (const { status } of result.outcomes ?? []) counts[status]++
	const created = result.countCreateAdapt ?? 0
	const notFound = result.notFoundPersons?.length ?? 0
	const ambiguous = new Set(result.dublicatePersons?.map(row => row.excelRowNumber)).size
	const legacySkips = result.outcomes ? 0
		: (result.notFoundProgramm?.length ?? 0)
			+ (result.haveAProgramm?.length ?? 0) + (result.haventPosDate?.length ?? 0)

	const messages = [`Создано карточек: ${created}.`]
	if (result.outcomes) messages.push(`Назначено полностью: ${counts.assigned}.`)
	if (counts.partial) messages.push(`Частично: ${counts.partial}.`)
	if (counts.skipped || legacySkips) messages.push(`Пропущено: ${counts.skipped || legacySkips}.`)
	if (counts.failed) messages.push(`Сбой назначения: ${counts.failed}.`)
	if (notFound) messages.push(`Сотрудник не найден: ${notFound}.`)
	if (ambiguous) messages.push(`Несколько совпадений: ${ambiguous}.`)
	if (result.retry) messages.push('Строки для повторной загрузки указаны ниже.')

	const hasIssues = counts.partial || counts.skipped || counts.failed
		|| notFound || ambiguous || legacySkips || result.retry
	return {
		variant: !created || hasIssues ? 'warning' : 'success',
		message: messages.join(' ')
	}
}
