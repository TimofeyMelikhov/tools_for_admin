import { Alert } from '@mui/material'

import type { AdaptationOutcome, AssignAdaptationResponse } from '@/features/adaptation/assign/model/types'

import { excelRowNumberColumn } from '@/shared/lib/excel'
import type { ColumnMap } from '@/shared/lib/excel'
import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'

import { assignAdaptationColumnMap } from '../model/excelMapping'
import { getAdaptationFeedback } from '../model/resultFeedback'
import styles from './assignAdaptation.module.scss'

const errorColumns = [excelRowNumberColumn, ...assignAdaptationColumnMap]
const outcomeColumns: ColumnMap = [
	excelRowNumberColumn,
	['ФИО', 'fullname'],
	['Результат', 'status'],
	['Номер карточки', 'adaptationId'],
	['Причина', 'details']
]
const statusNames: Record<AdaptationOutcome['status'], string> = {
	assigned: 'Назначено',
	partial: 'Требуется проверка карточки',
	skipped: 'Пропущено',
	failed: 'Сбой назначения'
}

export const AssignAdaptationErrors = ({
	data
}: {
	data?: AssignAdaptationResponse
}) => {
	if (!data) return null

	const feedback = getAdaptationFeedback(data)
	const outcomeRows = data.outcomes?.map(outcome => ({
		...outcome,
		status: statusNames[outcome.status],
		details: [outcome.reason, ...outcome.issues].filter(Boolean).join(' ')
	})) ?? []

	return (
		<div className={styles.errorsBlock}>
			<Alert severity={feedback.variant}>{feedback.message}</Alert>
			{outcomeRows.length > 0 && (
				<ExcelPreviewTable data={outcomeRows} columnMap={outcomeColumns} />
			)}
			{!!data.dublicatePersons?.length && (
				<div className={styles.errorsBlock}>
					Найдено несколько сотрудников с такими данными
					<ExcelPreviewTable data={data.dublicatePersons} columnMap={errorColumns} />
				</div>
			)}
			{!!data.notFoundPersons?.length && (
				<div className={styles.errorsBlock}>
					Сотрудники не найдены
					<ExcelPreviewTable data={data.notFoundPersons} columnMap={errorColumns} />
				</div>
			)}
			{!data.outcomes && !!data.notFoundProgramm?.length && (
				<div className={styles.errorsBlock}>
					Не найдены программы для следующих сотрудников:{' '}
					{data.notFoundProgramm.join(', ')}
				</div>
			)}
			{!data.outcomes && !!data.haveAProgramm?.length && (
				<div className={styles.errorsBlock}>
					Уже назначены программы для следующих сотрудников:{' '}
					{data.haveAProgramm.join(', ')}
				</div>
			)}
			{!data.outcomes && !!data.haventPosDate?.length && (
				<div className={styles.errorsBlock}>
					У сотрудников отсутствуют поля "Дата найма" и/или "Дата вступления в
					должность":
					{data.haventPosDate.join(', ')}
				</div>
			)}
		</div>
	)
}
