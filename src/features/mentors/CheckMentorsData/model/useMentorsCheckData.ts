import { useExcelData } from '@/shared/lib/excel'
import type { ExcelRow } from '@/shared/lib/excel'

import { useMentorsCheckDataMutation } from './queries'

export const useMentorsCheckData = () => {
	const { excelData, excelLength, onExcelParsed, clearExcel } = useExcelData()
	const {
		mutateAsync: checkMentorData,
		data,
		isPending: isLoading
	} = useMentorsCheckDataMutation()

	const submit = async (excelObj: ExcelRow[]) => {
		return checkMentorData({ excelObj })
	}

	return {
		excelData,
		excelLength,
		isLoading,
		data,
		onExcelParsed,
		clearExcel,
		submit
	}
}
