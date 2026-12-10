import { enqueueSnackbar } from 'notistack'
import { CustomProvider, DatePicker } from 'rsuite'
import ru from 'rsuite/locales/ru_RU'

import { formatDate } from '@/shared/lib/dateFormatter'

import 'rsuite/DateRangePicker/styles/index.css'

type Props = {
	value: string | null
	onChange: (value: string | null) => void
	disabled: boolean
}

export const DateControl = ({ value, onChange, disabled }: Props) => {
	const changeDateHandler = (date: Date | null) => {
		if (!date) {
			onChange(null)
			return
		}

		const today = new Date()
		today.setHours(0, 0, 0, 0)

		const inputDate = new Date(date)
		inputDate.setHours(0, 0, 0, 0)

		if (inputDate > today) {
			onChange(null)
			enqueueSnackbar('Дата начала адаптации не может быть позже сегодняшнего дня.', {
				variant: 'error',
				style: { fontSize: '14px' }
			})
			return
		}

		onChange(formatDate(date))
	}

	return (
		<CustomProvider locale={ru}>
			<DatePicker
				placeholder='Дата начала адаптации'
				format='dd.MM.yyyy'
				value={value ? new Date(`${value}T00:00:00`) : null}
				onChange={changeDateHandler}
				disabled={disabled}
				oneTap
			/>
		</CustomProvider>
	)
}
