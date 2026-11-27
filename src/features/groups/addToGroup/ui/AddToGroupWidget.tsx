import { GroupManagementWidget } from '@/features/groups/management'
import { ExcelTemplateDownloadButton } from '@/shared/ui/excelFlow'

export const AddToGroupWidget = () => (
	<GroupManagementWidget
		forcedAction='addToGroup'
		title='Добавление сотрудников в группу'
		submitText='Добавить сотрудников'
		titleSlot={
			<ExcelTemplateDownloadButton
				assetName='training-assignment-template.xlsx'
				fileName='Шаблон для добавления сотрудников в группу.xlsx'
			/>
		}
	/>
)
