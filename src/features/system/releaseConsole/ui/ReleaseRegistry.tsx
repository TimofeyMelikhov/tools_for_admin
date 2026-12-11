import { useState } from 'react'

import {
	Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogContentText,
	DialogTitle, Divider, LinearProgress, MenuItem, Paper, Stack, TextField, Typography
} from '@mui/material'

import type { ReleaseRecord, ReleaseTarget } from '../model/types'

type Props = {
	targets: ReleaseTarget[]
	target: ReleaseTarget | null
	onTargetChange: (target: ReleaseTarget | null) => void
	releases: ReleaseRecord[]
	loading: boolean
	busy: boolean
	error: Error | null
	onRefresh: () => void
	onRollback: (releaseId: string) => void
}

function getReleaseTitle(release: ReleaseRecord) {
	if (release.entry_type === 'rollback') return 'Откат'
	if (release.operation_type === 'publish') return 'Первичная публикация'
	if (release.operation_type === 'update') return 'Обновление'
	return 'Публикация'
}

type ReleaseStatus = 'all' | 'active' | 'rollback' | 'archived'

function matchesStatus(release: ReleaseRecord, status: ReleaseStatus) {
	switch (status) {
		case 'active': return release.is_current
		case 'rollback': return release.can_rollback
		case 'archived': return release.artifact_status === 'deleted'
		default: return true
	}
}

function compareTargets(a: ReleaseTarget, b: ReleaseTarget) {
	if (a.kind !== b.kind) return a.kind === 'web_project' ? -1 : 1
	return a.target_code.localeCompare(b.target_code)
}

export function ReleaseRegistry({ targets, target, onTargetChange, releases, loading, busy, error, onRefresh, onRollback }: Props) {
	const [selected, setSelected] = useState<ReleaseRecord | null>(null)
	const [status, setStatus] = useState<ReleaseStatus>('all')
	const [search, setSearch] = useState('')
	const query = search.trim().toLocaleLowerCase()
	const visibleReleases = releases.filter(release =>
		matchesStatus(release, status) && (!query ||
			[release.release_id, release.source_release_id, release.source_file, release.comment]
				.some(value => value?.toLocaleLowerCase().includes(query)))
	)
	const hasFilters = status !== 'all' || query !== ''

	return (
		<Paper component='section' variant='outlined' sx={{ p: { xs: 2, sm: 3 } }} aria-labelledby='release-registry-title'>
			<Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ xs: 'start', sm: 'center' }} justifyContent='space-between' gap={1} mb={1.5}>
				<Typography id='release-registry-title' component='h3' variant='h6'>Реестр выпусков</Typography>
				<Button variant='outlined' onClick={onRefresh} disabled={loading || busy}>Обновить</Button>
			</Stack>
			{loading && <LinearProgress aria-label='Загрузка реестра выпусков' sx={{ mb: 2 }} />}
			{error && <Alert severity='error' sx={{ mb: 2 }}>{error.message}</Alert>}
			{(targets.length > 0 || target) && (
				<Stack direction={{ xs: 'column', md: 'row' }} gap={1.5} mb={2}>
					<Autocomplete
						size='small'
						value={target}
						options={[...targets].sort(compareTargets)}
						groupBy={option => option.kind === 'web_project' ? 'Веб-проекты' : 'Библиотеки'}
						getOptionLabel={option => option.target_code}
						getOptionKey={option => option.kind + ':' + option.target_code}
						isOptionEqualToValue={(option, value) => option.kind === value.kind && option.target_code === value.target_code}
						onChange={(_, value) => {
							setStatus('all')
							setSearch('')
							onTargetChange(value)
						}}
						clearText='Сбросить выбор'
						openText='Открыть список'
						closeText='Закрыть список'
						noOptionsText='Ничего не найдено'
						renderInput={params => <TextField {...params} label='Проект или библиотека' />}
						sx={{
							flex: 1,
							minWidth: 0,
							'& .MuiAutocomplete-inputRoot.MuiOutlinedInput-root': { py: 0 }
						}}
					/>
					{target && (
						<>
							<TextField
								size='small'
								label='Поиск по выпускам'
								placeholder='Номер, файл или описание'
								value={search}
								onChange={event => setSearch(event.target.value)}
								sx={{ flex: 1, minWidth: 0 }}
							/>
							<TextField
								select
								size='small'
								label='Статус выпуска'
								value={status}
								onChange={event => setStatus(event.target.value as ReleaseStatus)}
								sx={{ minWidth: { md: 200 } }}
							>
								<MenuItem value='all'>Все выпуски</MenuItem>
								<MenuItem value='active'>Активный</MenuItem>
								<MenuItem value='rollback'>Доступен для отката</MenuItem>
								<MenuItem value='archived'>Архив очищен</MenuItem>
							</TextField>
						</>
					)}
				</Stack>
			)}
			{!loading && !error && !target && (
				<Typography color='text.secondary'>
					{targets.length ? 'Выберите проект или библиотеку, чтобы открыть историю выпусков.' : 'В реестре пока нет выпусков.'}
				</Typography>
			)}
			{target && !loading && !error && !visibleReleases.length && (
				<Typography color='text.secondary'>
					{hasFilters ? 'По этим условиям выпуски не найдены.' : 'У выбранного проекта или библиотеки пока нет выпусков.'}
				</Typography>
			)}
			{target && visibleReleases.length > 0 && (
				<Typography variant='body2' color='text.secondary' sx={{ mb: 2 }} role='status'>
					{hasFilters ? 'Найдено ' + visibleReleases.length + ' из ' + releases.length : 'Выпусков: ' + releases.length}
				</Typography>
			)}
			<Stack divider={<Divider />} spacing={2}>
				{target && visibleReleases.map(release => (
					<Box component='article' key={release.release_id}>
						<Stack direction='row' alignItems='center' flexWrap='wrap' gap={1} mb={0.75}>
							<Typography component='h4' variant='subtitle1' fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>
								{getReleaseTitle(release)}
							</Typography>
							<Chip size='small' variant='outlined' label={release.kind === 'web_project' ? 'Веб-проект' : 'Библиотека'} />
							{release.is_current && <Chip size='small' color='success' label='Активен' />}
							{release.artifact_status === 'deleted' && <Chip size='small' label='Архив очищен' />}
						</Stack>
						<Stack direction='row' flexWrap='wrap' gap={1} color='text.secondary'>
							<Typography variant='body2'>Выпуск {release.release_id}</Typography>
							{release.created_at && <Typography variant='body2'>{release.created_at}</Typography>}
							{release.source_file && <Typography variant='body2' sx={{ overflowWrap: 'anywhere' }}>{release.source_file}</Typography>}
							{release.kind === 'web_project' && release.file_count !== undefined && (
								<Typography variant='body2'>Файлов: {release.file_count}</Typography>
							)}
						</Stack>
						{release.source_release_id && <Typography variant='body2'>Восстановлен выпуск {release.source_release_id}</Typography>}
						{release.registry_object_id && <Typography variant='body2'>Карточка реестра {release.registry_object_id}</Typography>}
						{release.code_library_id && <Typography variant='body2'>Карточка библиотеки {release.code_library_id}</Typography>}
						{release.artifact_deleted_at && <Typography variant='body2' color='text.secondary'>Архив очищен {release.artifact_deleted_at}</Typography>}
						{release.comment && (
							<Typography sx={{ mt: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{release.comment}</Typography>
						)}
						{release.can_rollback && (
							<Button size='small' variant='outlined' disabled={busy} onClick={() => setSelected(release)} sx={{ mt: 1.25 }}>
								Откатить на этот выпуск
							</Button>
						)}
					</Box>
				))}
			</Stack>
			<Dialog open={selected !== null} onClose={() => setSelected(null)} aria-labelledby='release-rollback-title'>
				<DialogTitle id='release-rollback-title'>Откатить выпуск</DialogTitle>
				<DialogContent>
					<DialogContentText>
						Восстановить выпуск {selected?.release_id} для «{selected?.target_code}»?
						Файлы из выбранного выпуска будут перезаписаны.
					</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button autoFocus onClick={() => setSelected(null)}>Отмена</Button>
					<Button
						variant='contained'
						disabled={busy || !selected}
						onClick={() => {
							if (!selected || busy) return
							onRollback(selected.release_id)
							setSelected(null)
						}}
					>
						Подтвердить откат
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	)
}
