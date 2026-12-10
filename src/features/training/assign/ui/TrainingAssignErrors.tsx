import type { ExcelOperationResponse } from '@/shared/api/types'
import { excelRowNumberColumn } from '@/shared/lib/excel'
import { ExcelRetryNotice } from '@/shared/ui/excelFlow'
import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'

import { trainingAssignColumnMap } from '../model/excelMapping'

const errorColumns = [excelRowNumberColumn, ...trainingAssignColumnMap]

type Props = {
	data?: ExcelOperationResponse
	className?: string
}

export const TrainingAssignErrors = ({ data, className }: Props) => {
	if (!data) return null

	return (
		<div className={className}>
			<ExcelRetryNotice retry={data.retry} />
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
						data={data?.notFoundPersons ?? []}
						columnMap={errorColumns}
					/>
				</div>
			)}

			{!!data.prevAssign?.length && (
				<div>
					Были назначены ранее:
					<ExcelPreviewTable
						data={data?.prevAssign ?? []}
						columnMap={errorColumns}
					/>
				</div>
			)}

			{!!data.failedPersons?.length && (
				<div>
					Не удалось назначить:
					<ExcelPreviewTable
						data={data.failedPersons}
						columnMap={errorColumns}
					/>
				</div>
			)}
		</div>
	)
}
