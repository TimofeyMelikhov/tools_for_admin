import { type ReactNode, useMemo } from 'react'

import { Alert, Box, Button, Typography } from '@mui/material'
import Select from 'react-select'

import { ExcelPreviewTable } from '@/shared/ui/excelPreviewTable'
import { ExcelUploader } from '@/shared/ui/excelUploader'
import { Preloader } from '@/shared/ui/preloader'

import { groupManagementColumnMap } from '../model/excelMapping'
import type {
	CollaboratorOption,
	GroupAction,
	UploadListItem
} from '../model/types'
import { useGroupManagement } from '../model/useGroupManagement'

import { EditGroupTable } from './EditGroupTable'
import { GroupManagementErrors } from './GroupManagementErrors'
import styles from './groupManagement.module.scss'

type Props = {
	forcedAction?: GroupAction
	title?: string
	submitText?: string
	titleSlot?: ReactNode
}

export const GroupManagementWidget = ({
	forcedAction,
	title = 'Управление группами',
	submitText,
	titleSlot
}: Props) => {
	const {
		state,
		groups,
		groupsLoading,
		groupsError,
		filteredGroups,
		personsList,
		personsListLoading,
		personsError,
		collaboratorsOptions,
		collaboratorsLoading,
		collaboratorsError,
		manageData,
		isLoading,
		onExcelParsed,
		onCurrentGroupChange,
		onTargetGroupChange,
		onSearchChange,
		onSelectedUserChange,
		onSelectedUsersChange,
		clearExcel,
		buttonText,
		submit,
		showPersonsList,
		showExcelUploader
	} = useGroupManagement(forcedAction)

	const { excelObj, selectedAction, currentGroup, targetGroup, selectedUser } =
		state

	const showUserSelect = excelObj.length === 0
	const showSubmitButton =
		!!currentGroup && (excelObj.length > 0 || showPersonsList || !!selectedUser)

	const collaboratorValue: CollaboratorOption | null = useMemo(() => {
		if (!selectedUser) return null
		return {
			value: selectedUser.id,
			label: `${selectedUser.fullname} (${selectedUser.position_name})`,
			employee: selectedUser
		}
	}, [selectedUser])

	const currentGroupValue: UploadListItem | null = useMemo(() => {
		if (!currentGroup) return null
		return groups.find(g => g.id === currentGroup.id) ?? currentGroup
	}, [groups, currentGroup])

	const targetGroupValue: UploadListItem | null = useMemo(() => {
		if (!targetGroup) return null
		return filteredGroups.find(g => g.id === targetGroup.id) ?? null
	}, [filteredGroups, targetGroup])

	return (
		<div className={styles.container}>
			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: { md: '1fr auto 1fr' },
					rowGap: 1
				}}
			>
				{titleSlot && (
					<Box sx={{ gridColumn: { md: 3 }, gridRow: 1, justifySelf: 'end' }}>
						{titleSlot}
					</Box>
				)}
				<Typography
					variant='h4'
					gutterBottom
					align='center'
					sx={{ gridColumn: { md: 2 }, gridRow: { md: 1 } }}
				>
					{title}
				</Typography>
			</Box>
			{groupsError && <Alert severity='error'>{groupsError}</Alert>}

			<div className={styles.filters}>
				{selectedAction && (
					<>
						<Select<UploadListItem>
							options={groups}
							getOptionLabel={e => e.name}
							getOptionValue={e => e.id}
							onChange={opt => onCurrentGroupChange(opt ?? null)}
							placeholder='Выберите группу'
							value={currentGroupValue}
							isLoading={groupsLoading}
							noOptionsMessage={() => groupsError || 'Нет доступных групп'}
							isClearable
							isDisabled={groupsLoading || isLoading}
							className={styles.groupSelect}
						/>

						{selectedAction.value === 'moveToGroup' && (
							<Select<UploadListItem>
								options={filteredGroups}
								getOptionLabel={e => e.name}
								getOptionValue={e => e.id}
								onChange={opt => onTargetGroupChange(opt ?? null)}
								value={targetGroupValue}
								placeholder='Выберите целевую группу'
								noOptionsMessage={() => groupsError || 'Нет других групп для перемещения'}
								isClearable
								isDisabled={groupsLoading || isLoading}
								className={styles.groupSelect}
							/>
						)}

						{showUserSelect &&
							(selectedAction.value === 'installLeader' ||
								selectedAction.value === 'addToGroup') && (
								<Select<CollaboratorOption>
									options={collaboratorsOptions}
									onInputChange={(val, meta) => onSearchChange(val, meta)}
									onChange={opt => onSelectedUserChange(opt ?? null)}
									value={collaboratorValue}
									isLoading={collaboratorsLoading}
									isDisabled={isLoading}
									isClearable
									isSearchable
									placeholder='Введите ФИО сотрудника...'
									loadingMessage={() => 'Поиск сотрудников...'}
									noOptionsMessage={({ inputValue }) => collaboratorsError || (
										inputValue.trim().length < 2 ? 'Введите минимум два символа' : 'Сотрудники не найдены'
									)}
									styles={{
										control: base => ({ ...base, minWidth: '260px' })
									}}
								/>
							)}
					</>
				)}

				{showExcelUploader && (
					<ExcelUploader
						onSuccess={onExcelParsed}
						columnMap={groupManagementColumnMap}
					/>
				)}

				{!!excelObj.length && (
					<Button
						variant='contained'
						component='span'
						sx={{ fontSize: '14px' }}
						onClick={clearExcel}
						disabled={isLoading}
					>
						Очистить таблицу
					</Button>
				)}
			</div>
			{showUserSelect && collaboratorsError && <Alert severity='error'>{collaboratorsError}</Alert>}

			{!!excelObj.length && (
				<ExcelPreviewTable
					data={excelObj}
					columnMap={groupManagementColumnMap}
				/>
			)}

			{personsError && <Alert severity='error'>{personsError}</Alert>}
			{showPersonsList && personsList?.length === 0 && !personsError && (
				<Alert severity='info'>В группе нет участников.</Alert>
			)}
			{showPersonsList && !!personsList?.length && (
				<EditGroupTable
							personsList={personsList}
							mode={selectedAction?.value === 'installLeader' ? 'view' : 'select'}
							selectedUsers={state.selectedUsers}
							onSelectedUsersChange={onSelectedUsersChange}
				/>
			)}

			{showSubmitButton && (
				<Box sx={{ display: 'flex', gap: 2 }}>
					<Button
						variant='contained'
						onClick={submit}
						sx={{ mt: 2, mb: 2, ml: 'auto', fontSize: '14px' }}
						disabled={isLoading || groupsLoading || personsListLoading}
					>
						{submitText ?? buttonText}
					</Button>
				</Box>
			)}

			{(personsListLoading || isLoading) && <Preloader />}

			<GroupManagementErrors data={manageData} className={styles.errorsBlock} />
		</div>
	)
}
