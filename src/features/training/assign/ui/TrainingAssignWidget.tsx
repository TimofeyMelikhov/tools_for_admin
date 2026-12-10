import { useEffect, useState } from 'react'

import { Box, Button, Typography } from '@mui/material'
import { enqueueSnackbar } from 'notistack'

import { getApiErrorMessage } from '@/shared/api/types'
import type { ExcelRow } from '@/shared/lib/excel'
import { ExcelTemplateDownloadButton } from '@/shared/ui/excelFlow'
import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'
import { ExcelUploader } from '@/shared/ui/excelUploader'
import { Preloader } from '@/shared/ui/preloader'

import { trainingAssignColumnMap } from '../model/excelMapping'
import { useAssignTraining } from '../model/queries'
import type {
	ActionOption,
	Props,
	TrainingAction,
	TrainingAssignState
} from '../model/types'

import { CurrentItemSelect } from './CurrentItemSelect'
import { TimeInput } from './TimeInput'
import { TrainingAssignErrors } from './TrainingAssignErrors'
import styles from './trainingAssign.module.scss'

const ACTION_OPTIONS: ActionOption[] = [
	{ value: 'getCourses', label: 'Назначить курс' },
	{ value: 'getAssessments', label: 'Назначить тест' }
]

const optionByValue = (value: TrainingAction): ActionOption =>
	ACTION_OPTIONS.find(o => o.value === value) ?? { value, label: value }

const initialState: TrainingAssignState = {
	selectedAction: null,
	excelObj: [],
	currentObj: null,
	time: ''
}

export const TrainingAssignWidget = ({
	forcedAction,
	title = 'Назначение курсов и тестов',
	submitText = 'Назначить'
}: Props) => {
	const [state, setState] = useState<TrainingAssignState>(initialState)
	const {
		mutateAsync: assignTraining,
		data,
		reset,
		isPending: isLoading
	} = useAssignTraining()
	const { currentObj, excelObj, selectedAction, time } = state

	useEffect(() => {
		if (!forcedAction) return

		setState({ ...initialState, selectedAction: optionByValue(forcedAction) })
	}, [forcedAction])

	const shouldShowTime =
		selectedAction?.value === 'getCourses' ||
		selectedAction?.value === 'getAssessments'

	const shouldShowSubmit =
		excelObj.length > 0 && selectedAction !== null && currentObj !== null

	const handleExcelData = (rows: ExcelRow[]) => {
		setState(previous => ({ ...previous, excelObj: rows }))
	}

	const uploadToServer = async () => {
		try {
			const res = await assignTraining({
				currentObj,
				excelObj,
				selectedAction,
				time
			})

			const hasErrors =
				(res.notFoundPersons?.length ?? 0) > 0 ||
				(res.dublicatePersons?.length ?? 0) > 0 ||
				(res.failedPersons?.length ?? 0) > 0 ||
				res.retry !== undefined
			const alreadyAssigned = res.prevAssign?.length ?? 0

			if (hasErrors || alreadyAssigned > 0) {
				const message = [
					res.retry ? `Обработано ${res.retry.processedRows} из ${res.retry.totalRows} строк.` : '',
					`Назначено: ${res.counterPersons ?? 0} из ${excelObj.length}.`,
					alreadyAssigned > 0 ? `Назначено ранее: ${alreadyAssigned}.` : '',
					hasErrors ? 'Проверьте строки под таблицей.' : ''
				].filter(Boolean).join(' ')
				enqueueSnackbar(
					message,
					{ variant: hasErrors ? 'warning' : 'info', style: { fontSize: '14px' } }
				)
				return
			}

			enqueueSnackbar(`Назначено: ${res.counterPersons ?? 0} из ${excelObj.length}.`, {
				variant: 'success',
				style: { fontSize: '14px' }
			})
		} catch (error) {
			enqueueSnackbar(getApiErrorMessage(error) || 'Не удалось назначить обучение.', {
				variant: 'error',
				style: { fontSize: '14px' }
			})
			console.error('Ошибка при загрузке на сервер:', error)
		}
	}

	return (
		<div className={styles.container}>
			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: { md: '1fr auto 1fr' },
					rowGap: 1
				}}
			>
				<Box sx={{ gridColumn: { md: 3 }, gridRow: 1, justifySelf: 'end' }}>
					<ExcelTemplateDownloadButton
						assetName='training-assignment-template.xlsx'
						fileName='Шаблон для назначения курсов и тестов.xlsx'
					/>
				</Box>
				<Typography
					variant='h4'
					gutterBottom
					align='center'
					sx={{ gridColumn: { md: 2 }, gridRow: { md: 1 } }}
				>
					{title}
				</Typography>
			</Box>

			<div className={styles.filters}>
				{selectedAction && (
					<CurrentItemSelect
						method={selectedAction.value}
						value={currentObj}
						onChange={opt => {
							reset()
							setState(previous => ({ ...previous, currentObj: opt }))
						}}
					/>
				)}

				{shouldShowTime && (
					<TimeInput
						className={styles.timeInput}
						value={time}
						onChange={v => setState(previous => ({ ...previous, time: v }))}
					/>
				)}

				{excelObj.length === 0 && (
					<ExcelUploader
						onSuccess={handleExcelData}
						columnMap={trainingAssignColumnMap}
					/>
				)}

				{!!excelObj.length && (
					<Button
						variant='text'
						component='span'
						sx={{ fontSize: '12px' }}
						onClick={() => {
							reset()
							setState(previous => ({ ...previous, excelObj: [] }))
						}}
					>
						Очистить таблицу
					</Button>
				)}
			</div>

			{!!excelObj.length && (
				<div className={styles.tableTitle}>Превью данных файла:</div>
			)}

			<ExcelPreviewTable data={excelObj} columnMap={trainingAssignColumnMap} />

			{shouldShowSubmit && (
				<Box sx={{ display: 'flex' }}>
					<Button
						variant='contained'
						component='span'
						onClick={uploadToServer}
						sx={{ mt: 2, mb: 2, ml: 'auto', fontSize: '14px' }}
						disabled={isLoading}
					>
						{submitText}
					</Button>
				</Box>
			)}

			{isLoading && <Preloader />}

			<TrainingAssignErrors data={data} className={styles.errorsBlock} />
		</div>
	)
}
