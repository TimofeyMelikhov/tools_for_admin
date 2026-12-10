import { apiRequest } from '@/shared/api/client'
import { ApiMethods } from '@/shared/api/types'
import type { ExcelObj } from '@/shared/lib/excel'

import type { MentorOperationResult } from '../../model/mentorOperationResult'

export const updateRewards = (body: ExcelObj) =>
	apiRequest<MentorOperationResult, ExcelObj>({
		apiMethod: ApiMethods.REWARDS_UPDATE,
		body,
		httpMethod: 'post'
	})
