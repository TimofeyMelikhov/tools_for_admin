import type { ColumnMap } from '@/shared/lib/excel'
import { excelRowNumberColumn } from '@/shared/lib/excel'

export const mentorCheckResultColumnMap: ColumnMap = [
	excelRowNumberColumn,
	['Специалист', 'fullname'],
	['Наставник', 'mentor'],
	['Результат проверки', 'checkStatus'],
	['Процедура отбора', 'selection_procedure'],
	['Птенец в заботливых руках', 'mentor_award_chick'],
	['Мудрая сова', 'mentor_award_owl'],
	['Дата изменения', 'date_modified'],
	['Должность специалиста', 'position_name'],
	['Должность наставника', 'mentor_position_name'],
	['Подразделение наставника', 'mentor_subdivision'],
	['Состояние', 'state'],
	['Вид наставничества', 'type_of_mentoring']
]
