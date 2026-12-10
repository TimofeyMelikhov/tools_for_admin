import { currentDate } from '@/shared/lib/dateFormatter'
import type { ColumnMap } from '@/shared/lib/excel'
import { DownloadExcelButton } from '@/shared/ui/downloadExcelButton'
import { ExcelFlow } from '@/shared/ui/excelFlow'
import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'

import { getMentorOperationFeedback } from '../../model/mentorOperationResult'
import { MentorImportResult } from '../../ui/MentorImportResult'
import { mentorProfileColumnMap } from '../model/excelMapping'
import { mergeMentoringRows } from '../model/mergeMentoringRows'
import { mentorCheckResultColumnMap } from '../model/mentorCheckResultColumnMap'
import { useMentorsCheckData } from '../model/useMentorsCheckData'

import styles from './CheckMentorsData.module.scss'

const completedLabel = 'Наставники найдены в строках'
const checkInputColumns: ColumnMap = [
	['Наставник', 'mentor'],
	['Должность наставника', 'mentor_position_name']
]

const mentorsCheckFlowConfig = {
	columnMap: mentorProfileColumnMap,
	texts: {
		title: 'Проверка данных наставников из Excel файла',
		previewTitle: 'Исходный файл:',
		clearButton: 'Очистить таблицу',
		submitButton: 'Получить данные',
		successToast: 'Проверка данных завершена.',
		errorToast: 'Не удалось получить результат проверки данных наставников.'
	},
	classes: {
		container: styles.container,
		tableTitle: styles.tableTitle,
		errorsBlock: styles.errorsBlock
	}
}

export const CheckMentorsDataWidget = () => {
	const {
		data,
		clearExcel,
		excelData,
		excelLength,
		isLoading,
		onExcelParsed,
		submit
	} = useMentorsCheckData()

	return (
		<div className={styles.container}>
			<ExcelFlow
				{...mentorsCheckFlowConfig}
				excelData={excelData}
				excelLength={excelLength}
				isLoading={isLoading}
				result={data}
				onExcelParsed={onExcelParsed}
				onClear={clearExcel}
				onSubmit={submit}
				getResultFeedback={result => getMentorOperationFeedback(result, completedLabel)}
				renderErrors={result => {
					if (!result) return null
					const rows = mergeMentoringRows(excelData, result)

					return (
						<>
							<MentorImportResult result={result} completedLabel={completedLabel} inputColumns={checkInputColumns} />
							<div className={styles.resultBlock}>
								<div className={styles.resultTitle}>Результат проверки</div>
								<ExcelPreviewTable data={rows} columnMap={mentorCheckResultColumnMap} />
								<div className={styles.excelButton}>
									<DownloadExcelButton
										buttonText='Скачать Excel'
										fileName={`Результат проверки наставников ${currentDate()}`}
										data={rows}
										columnMap={mentorCheckResultColumnMap}
										sheetName='Результат'
										variant='contained'
										size='small'
									/>
								</div>
							</div>
						</>
					)
				}}
			/>
		</div>
	)
}
