import { mentorProfileColumnMap } from '@/features/mentors/MentorProfile/model/excelMapping'
import { useMentorProfileUpdate } from '@/features/mentors/MentorProfile/model/useMentorProfileUpdate'

import { ExcelFlow } from '@/shared/ui/excelFlow'

import { getMentorOperationFeedback } from '../../model/mentorOperationResult'
import { MentorImportResult } from '../../ui/MentorImportResult'
import styles from './mentorProfile.module.scss'

const completedLabel = 'Профили обновлены в строках'

const mentorProfileFlowConfig = {
	columnMap: mentorProfileColumnMap,
	texts: {
		title: 'Установка дат процедуры отбора',
		previewTitle: 'Превью данных файла:',
		clearButton: 'Очистить таблицу',
		submitButton: 'Установить дату',
		successToast: 'Обновление профилей завершено.',
		errorToast: 'Не удалось получить результат обновления профилей.'
	},
	classes: {
		container: styles.container,
		tableTitle: styles.tableTitle,
		errorsBlock: styles.errorsBlock
	}
}

export const MentorProfileUpdateWidget = () => {
	const {
		excelData,
		excelLength,
		isLoading,
		data,
		onExcelParsed,
		clearExcel,
		submit
	} = useMentorProfileUpdate()

	return (
		<ExcelFlow
			{...mentorProfileFlowConfig}
			excelData={excelData}
			excelLength={excelLength}
			isLoading={isLoading}
			result={data}
			onExcelParsed={onExcelParsed}
			onClear={clearExcel}
			onSubmit={submit}
			getResultFeedback={result => getMentorOperationFeedback(result, completedLabel)}
			renderErrors={result => (
				<MentorImportResult result={result} completedLabel={completedLabel} inputColumns={mentorProfileColumnMap} />
			)}
		/>
	)
}
