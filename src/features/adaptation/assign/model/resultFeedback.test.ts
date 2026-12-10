import { describe, expect, it } from 'vitest'

import { getAdaptationFeedback } from './resultFeedback'
import type { AdaptationOutcome, AssignAdaptationResponse } from './types'

const response: AssignAdaptationResponse = {
	countCreateAdapt: 0,
	notFoundPersons: [],
	dublicatePersons: [],
	haveAProgramm: [],
	notFoundProgramm: [],
	haventPosDate: [],
	outcomes: []
}

const outcome: AdaptationOutcome = {
	personId: '7172149230755118139',
	fullname: 'Сотрудник',
	excelRowNumber: 23,
	adaptationId: '',
	status: 'skipped',
	reason: 'Не найдена подходящая типовая программа адаптации.',
	issues: []
}

describe('getAdaptationFeedback', () => {
	it('показывает предупреждение, когда ни одной карточки не создано', () => {
		const feedback = getAdaptationFeedback({ ...response, outcomes: [outcome] })
		expect(feedback.variant).toBe('warning')
		expect(feedback.message).toContain('Создано карточек: 0.')
		expect(feedback.message).toContain('Пропущено: 1.')
	})

	it('считает созданную карточку с ошибкой отдельно от полных назначений', () => {
		const feedback = getAdaptationFeedback({
			...response,
			countCreateAdapt: 2,
			outcomes: [{ ...outcome, status: 'partial' }, { ...outcome, status: 'assigned' }]
		})
		expect(feedback.variant).toBe('warning')
		expect(feedback.message).toContain('Создано карточек: 2. Назначено полностью: 1. Частично: 1.')
	})
})
