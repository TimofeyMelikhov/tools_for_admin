import { assignAdaptationColumnMap } from '@/features/adaptation/assign/model/excelMapping'
import { useAssignAdaptation } from '@/features/adaptation/assign/model/useAssignAdaptation'

import { ExcelFlow } from '@/shared/ui/excelFlow'

import { getAdaptationFeedback } from '../model/resultFeedback'
import { AssignAdaptationErrors } from './AssignAdaptationErrors'
import { DateControl } from './DateControl'
import styles from './assignAdaptation.module.scss'

const assignAdaptationFlowConfig = {
	columnMap: assignAdaptationColumnMap,
	texts: {
		title: 'Назначение адаптации',
		previewTitle: 'Исходный файл',
		clearButton: 'Очистить таблицу',
		submitButton: 'Назначить адаптацию',
		successToast: 'Все записи успешно обработаны!',
		errorToast: 'Не удалось получить результат назначения адаптации.'
	},
	classes: {
		container: styles.container,
		tableTitle: styles.tableTitle,
		errorsBlock: styles.errorsBlock
	}
}

export const AssignAdaptationWidget = () => {
	const {
		excelObj,
		startDateAdapt,
		data,
		isLoading,
		onExcelParsed,
		clearExcel,
		setStartDateValue,
		submit
	} = useAssignAdaptation()

	return (
		<ExcelFlow
			{...assignAdaptationFlowConfig}
			excelData={excelObj}
			excelLength={excelObj.length}
			isLoading={isLoading}
			result={data}
			onExcelParsed={onExcelParsed}
			onClear={clearExcel}
			onSubmit={submit}
			controlsSlot={
				<DateControl
					value={startDateAdapt}
					onChange={setStartDateValue}
					disabled={isLoading}
				/>
			}
			submitDisabled={!startDateAdapt}
			getResultFeedback={getAdaptationFeedback}
			renderErrors={result => <AssignAdaptationErrors data={result} />}
		/>
	)
}
