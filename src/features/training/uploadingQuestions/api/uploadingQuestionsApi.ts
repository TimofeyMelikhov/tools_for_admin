import { apiRequest } from '@/shared/api/client'
import { ApiMethods, type ExcelOperationResponse } from '@/shared/api/types'
import type { ExcelObj } from '@/shared/lib/excel'

export const uploadQuestions = async (body: ExcelObj) => {
	const result = await apiRequest<ExcelOperationResponse, ExcelObj>({
		apiMethod: ApiMethods.UPLOADING_QUESTIONS,
		body,
		httpMethod: 'post'
	})

	if (result.success === false) throw result
	return result
}
