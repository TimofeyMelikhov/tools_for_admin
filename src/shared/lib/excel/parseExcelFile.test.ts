import { expect, it } from 'vitest'
import * as XLSX from 'xlsx'

import { parseExcelFile } from './parseExcelFile'

it('сохраняет номера строк листа при смещённом заголовке и пустой строке', async () => {
	const workbook = XLSX.utils.book_new()
	const sheet = XLSX.utils.aoa_to_sheet([])
	XLSX.utils.sheet_add_aoa(sheet, [
		['Сотрудник', 'Должность'],
		['Первый сотрудник', 'Разработчик'],
		[],
		['Второй сотрудник', 'Аналитик']
	], { origin: 'B3' })
	XLSX.utils.book_append_sheet(workbook, sheet, 'Импорт')
	const content = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
	const file = new File([content], 'import.xlsx')

	await expect(parseExcelFile(file, [
		['Сотрудник', 'fullname'],
		['Должность', 'position_name']
	])).resolves.toEqual([
		{ excelRowNumber: 4, fullname: 'Первый сотрудник', position_name: 'Разработчик' },
		{ excelRowNumber: 5, fullname: null, position_name: null },
		{ excelRowNumber: 6, fullname: 'Второй сотрудник', position_name: 'Аналитик' }
	])
})
