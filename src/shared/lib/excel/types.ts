export type ExcelRow = Record<string, string | number | null | undefined>

export type ColumnMap = ReadonlyArray<[rusHeader: string, fieldKey: string]>

export const excelRowNumberColumn: ColumnMap[number] = ['Строка Excel', 'excelRowNumber']

export type ExcelObj = {
	excelObj: ExcelRow[]
}
