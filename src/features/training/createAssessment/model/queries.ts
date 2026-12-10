import { useMutation, useQuery } from '@tanstack/react-query'

import { createAssessment, getRecentQuestions } from '../api/createAssessmentApi'

import type { QuestionDateRange } from './types'

export const createAssessmentQueryKeys = {
	all: ['create-assessment'] as const,
	recentQuestions: ({ dateFrom, dateTo }: QuestionDateRange) =>
		[...createAssessmentQueryKeys.all, 'recent-questions', dateFrom, dateTo] as const
}

export const useRecentQuestions = (dateRange: QuestionDateRange, enabled: boolean) =>
	useQuery({
		queryKey: createAssessmentQueryKeys.recentQuestions(dateRange),
		queryFn: () => getRecentQuestions(dateRange),
		enabled
	})

export const useCreateAssessment = () =>
	useMutation({ mutationFn: createAssessment })
