import styles from './rewardsUpdate.module.scss'
import { rewardsUpdateColumnMap } from '@/features/mentors/rewardsUpdate/model/excelMapping'
import { useRewardsUpdate } from '@/features/mentors/rewardsUpdate/model/useRewardsUpdate'
import { ExcelFlow } from '@/shared/ui/excelFlow'

import { getMentorOperationFeedback } from '../../model/mentorOperationResult'
import { MentorImportResult } from '../../ui/MentorImportResult'

const completedLabel = 'Награды обновлены в строках'

const rewardsUpdateFlowConfig = {
	columnMap: rewardsUpdateColumnMap,
	texts: {
		title: 'Обновление наград наставников',
		previewTitle: 'Превью данных файла:',
		clearButton: 'Очистить таблицу',
		submitButton: 'Обновить награды',
		successToast: 'Обновление наград завершено.',
		errorToast: 'Не удалось получить результат обновления наград.'
	},
	classes: {
		container: styles.container,
		tableTitle: styles.tableTitle,
		errorsBlock: styles.errorsBlock
	}
}

export const RewardsUpdateWidget = () => {
	const {
		excelData,
		excelLength,
		isLoading,
		data,
		onExcelParsed,
		clearExcel,
		submit
	} = useRewardsUpdate()

	return (
		<ExcelFlow
			{...rewardsUpdateFlowConfig}
			excelData={excelData}
			excelLength={excelLength}
			isLoading={isLoading}
			result={data}
			onExcelParsed={onExcelParsed}
			onClear={clearExcel}
			onSubmit={submit}
			getResultFeedback={result => getMentorOperationFeedback(result, completedLabel)}
			renderErrors={result => (
				<MentorImportResult result={result} completedLabel={completedLabel} inputColumns={rewardsUpdateColumnMap} />
			)}
		/>
	)
}
