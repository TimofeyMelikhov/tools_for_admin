import { Alert } from '@mui/material'

import { excelRowNumberColumn, type ColumnMap } from '@/shared/lib/excel'
import { ExcelRetryNotice } from '@/shared/ui/excelFlow'
import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'

import { groupManagementColumnMap } from '../model/excelMapping'
import type { ManagementGroupResponse } from '../model/types'

const errorColumns = [excelRowNumberColumn, ...groupManagementColumnMap]
const outcomeColumns: ColumnMap = [
	excelRowNumberColumn,
	['Сотрудник', 'fullname'],
	['Причина', 'reason']
]

type Props = {
	data?: ManagementGroupResponse
	className?: string
}

export const GroupManagementErrors = ({ data, className }: Props) => {
	if (!data) return null

	return (
		<div className={className}>
			{!data.success && data.message && (
				<Alert severity={data.code === 500 ? 'error' : 'warning'}>{data.message}</Alert>
			)}
			<ExcelRetryNotice retry={data.retry} />
			{!!data.personIssues?.length && (
				<div>
					Операция не завершена для следующих сотрудников
					<ExcelPreviewTable data={data.personIssues} columnMap={outcomeColumns} />
				</div>
			)}
			{!data.personIssues?.length && !!data.notProcessed?.length && (
				<div>Операция не завершена для следующих сотрудников {data.notProcessed.join(', ')}</div>
			)}
			{!!data.unchangedPersons?.length && (
				<div>
					Сотрудники без изменений
					<ExcelPreviewTable data={data.unchangedPersons} columnMap={outcomeColumns} />
				</div>
			)}
			{!!data.dublicatePersons?.length && (
				<div>
					Найдено несколько сотрудников с такими данными
					<ExcelPreviewTable
						data={data.dublicatePersons}
						columnMap={errorColumns}
					/>
				</div>
			)}

			{!!data.notFoundPersons?.length && (
				<div>
					Сотрудники не найдены
					<ExcelPreviewTable
						data={data.notFoundPersons}
						columnMap={errorColumns}
					/>
				</div>
			)}
		</div>
	)
}
