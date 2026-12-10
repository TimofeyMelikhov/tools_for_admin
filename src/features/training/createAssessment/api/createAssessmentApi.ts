import { apiRequest } from '@/shared/api/client'
import { ApiMethods } from '@/shared/api/types'

import type {
	AssessmentQuestion,
	CreateAssessmentRequest,
	CreateAssessmentResponse,
	QuestionDateRange
} from '../model/types'

export const getRecentQuestions = (body: QuestionDateRange) =>
	apiRequest<AssessmentQuestion[], QuestionDateRange>({
		apiMethod: ApiMethods.GET_RECENT_QUESTIONS,
		body,
		httpMethod: 'post'
	})

export const createAssessment = async (body: CreateAssessmentRequest) => {
	const result = await apiRequest<CreateAssessmentResponse, CreateAssessmentRequest>({
		apiMethod: ApiMethods.CREATE_ASSESSMENT,
		body,
		httpMethod: 'post'
	})

	if (result.success === false) throw result
	return result
}
