import { Alert, Box, Typography } from '@mui/material'

import { excelRowNumberColumn, type ColumnMap } from '@/shared/lib/excel'
import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'

import { getMentorOperationFeedback, type MentorOperationResult } from '../model/mentorOperationResult'

const candidateColumns: ColumnMap = [
	excelRowNumberColumn,
	['ФИО', 'fullname'],
	['Должность', 'position_name'],
	['Подразделение', 'position_parent_name'],
	['ID сотрудника', 'id']
]

const outcomeColumns: ColumnMap = [
	...candidateColumns.slice(0, -1),
	['Причина', 'reason']
]

type Props = {
	result?: MentorOperationResult
	completedLabel: string
	inputColumns: ColumnMap
}

export const MentorImportResult = ({ result, completedLabel, inputColumns }: Props) => {
	if (!result) return null

	const feedback = getMentorOperationFeedback(result, completedLabel)
	const sections = [
		{ title: 'Сотрудники не найдены', rows: result.notFoundPersons ?? [], columns: [excelRowNumberColumn, ...inputColumns] },
		{ title: 'Найдено несколько сотрудников для одной строки', rows: result.dublicatePersons ?? [], columns: candidateColumns },
		{ title: 'Строки, которые требуют проверки', rows: result.failedPersons ?? [], columns: outcomeColumns },
		{ title: 'Строки без изменений', rows: result.unchangedPersons ?? [], columns: outcomeColumns }
	]

	return (
		<Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, my: 2 }}>
			<Alert severity={feedback.variant}>{feedback.message}</Alert>
			{sections.filter(section => section.rows.length).map(section => (
				<Box key={section.title}>
					<Typography variant='subtitle1'>{section.title}</Typography>
					<ExcelPreviewTable data={section.rows} columnMap={section.columns} />
				</Box>
			))}
		</Box>
	)
}
