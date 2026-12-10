import { useState } from 'react'

import { Box, Typography } from '@mui/material'
import { enqueueSnackbar } from 'notistack'

import { getApiErrorMessage } from '@/shared/api/types'
import type { ExcelRow } from '@/shared/lib/excel'
import { Preloader } from '@/shared/ui/preloader'

import { ErrorsSection } from './ErrorsSection'
import styles from './ExcelFlow.module.scss'
import type { ExcelFlowProps, ExcelFlowResult } from './ExcelFlow.types'
import { ExcelRetryNotice } from './ExcelRetryNotice'
import { PreviewSection } from './PreviewSection'
import { SubmitSection } from './SubmitSection'
import { UploadSection } from './UploadSection'

export const ExcelFlow = <TRes extends ExcelFlowResult>(
	props: ExcelFlowProps<TRes>
) => {
	const {
		columnMap,
		errorsColumnMap,
		excelData,
		excelLength,
		isLoading,
		result,
		onExcelParsed,
		onClear,
		onSubmit,
		texts,
		classes,
		titleSlot,
		controlsSlot,
		submitDisabled,
		getResultFeedback,
		renderErrors
	} = props

	const hasData = excelData.length > 0
	const [submittedRows, setSubmittedRows] = useState<ExcelRow[]>()
	const currentResult = !isLoading && submittedRows === excelData ? result : undefined

	const handleSubmit = async () => {
		setSubmittedRows(excelData)
		try {
			const res = await onSubmit(excelData)

			if (res && getResultFeedback) {
				const { message, variant } = getResultFeedback(res)
				enqueueSnackbar(message, { variant, style: { fontSize: '14px' } })
				return
			}

			if (res?.retry) {
				enqueueSnackbar(
					`Обработано ${res.retry.processedRows} из ${res.retry.totalRows} строк. Строки для повторной загрузки указаны ниже.`,
					{ variant: 'warning' }
				)
				return
			}

			const processed = res?.counterPersons ?? 0
			const dup = res?.dublicatePersons?.length ?? 0
			const nf = res?.notFoundPersons?.length ?? 0
			const hasErrors = dup > 0 || nf > 0

			if (hasErrors) {
				const msg =
					texts.warningToast?.({ processed, total: excelLength }) ??
					`Обработано ${processed} из ${excelLength} записей. Есть ошибки.`
				enqueueSnackbar(msg, {
					variant: 'warning',
					style: { fontSize: '14px' }
				})
				return
			}

			if (res?.success === false) {
				enqueueSnackbar(res.message || texts.errorToast, {
					variant: 'error',
					style: { fontSize: '14px' }
				})
				return
			}

			enqueueSnackbar(texts.successToast, {
				variant: 'success',
				style: { fontSize: '14px' }
			})
		} catch (e) {
			enqueueSnackbar(getApiErrorMessage(e) || texts.errorToast, {
				variant: 'error',
				style: { fontSize: '14px' }
			})
			console.error('ExcelFlow submit error:', e)
		}
	}

  return (
    <Box
      className={`${styles.container} ${classes?.container ?? ''}`.trim()}
      sx={{ position: 'relative' }}
    >
      {titleSlot ? (
        <Box sx={{ position: 'absolute', top: 0, right: 0, zIndex: 1 }}>
          {titleSlot}
        </Box>
      ) : null}

			<Typography variant='h4' gutterBottom align='center'>
				{texts.title}
			</Typography>

			{texts.subtitle ? (
				<Typography
					variant='body2'
					align='center'
					sx={{ color: '#666', mb: 2 }}
				>
					{texts.subtitle}
				</Typography>
			) : null}

			<UploadSection
				isVisible={!hasData}
				columnMap={columnMap}
				onSuccess={onExcelParsed}
			/>

			<PreviewSection
				excelData={excelData}
				isVisibleTitle={hasData}
				previewTitle={texts.previewTitle}
				clearButton={texts.clearButton}
				onClear={onClear}
				classNameTableTitle={classes?.tableTitle}
				controlsSlot={controlsSlot}
				columnMap={columnMap}
			/>

			{!currentResult?.success && (
				<SubmitSection
					isVisible={excelLength > 0}
					isLoading={isLoading || !!submitDisabled}
					buttonText={texts.submitButton}
					onClick={handleSubmit}
				/>
			)}

			{isLoading ? <Preloader /> : null}
			<ExcelRetryNotice retry={currentResult?.retry} />

			{renderErrors ? (
				renderErrors(currentResult)
			) : (
				<ErrorsSection
					result={currentResult}
					texts={texts}
					className={classes?.errorsBlock}
					columnMap={errorsColumnMap ?? columnMap}
				/>
			)}
    </Box>
  )
}
