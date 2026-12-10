import { apiRequest } from '@/shared/api/client'
import { ApiMethods } from '@/shared/api/types'
import type { ExcelObj } from '@/shared/lib/excel'

import type { MentorOperationResult } from '../../model/mentorOperationResult'

export const updateMentorProfile = (body: ExcelObj) =>
	apiRequest<MentorOperationResult, ExcelObj>({
		apiMethod: ApiMethods.MENTORS_PROFILE_UPDATE,
		body,
		httpMethod: 'post'
	})
