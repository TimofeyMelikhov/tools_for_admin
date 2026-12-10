import { Alert } from '@mui/material'

import type { ExcelRetry } from '@/shared/api/types'

export const ExcelRetryNotice = ({ retry }: { retry?: ExcelRetry }) => {
	if (!retry?.ranges.length) return null

	const rows = (retry.excelRanges ?? retry.ranges).map(({ firstRow, lastRow }) =>
		firstRow === lastRow ? String(firstRow) : `${firstRow}–${lastRow}`
	).join(', ')

	return (
		<Alert severity='warning' sx={{ my: 2 }}>
			Проверено {retry.processedRows} из {retry.totalRows} строк.
			{' '}{retry.excelRanges ? 'Строки Excel' : 'Строки данных'} {rows} остались без проверки
			из-за сбоя запроса к базе.
			{' '}Повторите загрузку этих строк целиком.
			{!retry.excelRanges && ' Нумерация начинается с первой строки после заголовка.'}
		</Alert>
	)
}
