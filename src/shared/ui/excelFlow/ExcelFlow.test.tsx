import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { enqueueSnackbar } from 'notistack'
import { expect, it, vi } from 'vitest'

import type { ExcelRow } from '@/shared/lib/excel'

import { ExcelFlow } from './ExcelFlow'
import type { ExcelFlowProps, ExcelFlowResult } from './ExcelFlow.types'

vi.mock('notistack', () => ({ enqueueSnackbar: vi.fn() }))

it('показывает строки для повторной загрузки только для обработанного файла', async () => {
	const result: ExcelFlowResult = {
		notFoundPersons: [{ fullname: 'Сотрудник не найден', excelRowNumber: 34 }],
		retry: {
			processedRows: 1000,
			totalRows: 1501,
			ranges: [{ firstRow: 501, lastRow: 1000 }, { firstRow: 1501, lastRow: 1501 }],
			excelRanges: [{ firstRow: 502, lastRow: 1001 }, { firstRow: 1502, lastRow: 1502 }]
		}
	}
	const fileRows: ExcelRow[] = [{ fullname: 'Сотрудник из исходного файла' }]
	const props: ExcelFlowProps = {
		columnMap: [['Сотрудник', 'fullname']],
		excelData: fileRows,
		excelLength: fileRows.length,
		isLoading: false,
		onExcelParsed: vi.fn(),
		onClear: vi.fn(),
		onSubmit: vi.fn().mockResolvedValue(result),
		texts: {
			title: 'Операция',
			previewTitle: 'Исходный файл',
			clearButton: 'Очистить',
			submitButton: 'Обработать',
			successToast: 'Все записи обработаны',
			errorToast: 'Ошибка'
		}
	}
	const { rerender } = render(<ExcelFlow {...props} />)

	fireEvent.click(screen.getByText('Обработать'))
	await waitFor(() => {
		expect(enqueueSnackbar).toHaveBeenCalledWith(
			expect.stringContaining('Обработано 1000 из 1501 строк'),
			{ variant: 'warning' }
		)
	})
	rerender(<ExcelFlow {...props} result={result} />)

	const notice = screen.getByRole('alert')
	expect(notice).toHaveTextContent('Проверено 1000 из 1501 строк.')
	expect(notice).toHaveTextContent('Строки Excel 502–1001, 1502 остались без проверки из-за сбоя запроса к базе.')
	expect(screen.getByRole('columnheader', { name: 'Строка Excel' })).toBeInTheDocument()
	expect(screen.getByRole('cell', { name: '34' })).toBeInTheDocument()

	rerender(
		<ExcelFlow {...props} result={result} excelData={[{ fullname: 'Новый файл' }]} />
	)
	expect(screen.queryByRole('alert')).toBeNull()
	expect(screen.queryByRole('cell', { name: '34' })).toBeNull()
})
