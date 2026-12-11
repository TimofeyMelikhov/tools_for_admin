import { useRef, useState } from 'react'

import { Alert, Stack, Typography } from '@mui/material'
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { listReleases, listReleaseTargets, publishRelease, rollbackRelease } from '../api/releaseConsoleApi'
import type { ReleaseOperation, ReleaseTarget } from '../model/types'
import { ReleaseForm } from './ReleaseForm'
import { ReleaseRegistry } from './ReleaseRegistry'

const registryKey = ['project-release-registry'] as const
const registryQueryOptions = {
	staleTime: Infinity,
	gcTime: Infinity,
	refetchOnReconnect: false,
	retry: false
} as const

export function ReleaseConsole() {
	const queryClient = useQueryClient()
	const running = useRef(false)
	const [target, setTarget] = useState<ReleaseTarget | null>(null)
	const targets = useQuery({
		...registryQueryOptions,
		queryKey: [...registryKey, 'targets'],
		queryFn: listReleaseTargets
	})
	const registry = useQuery({
		...registryQueryOptions,
		queryKey: [...registryKey, 'history', target?.kind, target?.target_code],
		queryFn: target ? () => listReleases(target) : skipToken
	})
	const operation = useMutation({
		mutationFn: (input: ReleaseOperation) => input.type === 'publish'
			? publishRelease(input.release)
			: rollbackRelease(input.releaseId),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: registryKey })
	})

	const submit = async (input: ReleaseOperation) => {
		if (running.current) return false

		running.current = true
		try {
			await operation.mutateAsync(input)
			return true
		} catch {
			return false
		} finally {
			running.current = false
		}
	}

	const release = operation.data

	return (
		<Stack spacing={2.5}>
			<Typography component='h2' variant='h5'>Консоль релизов</Typography>
			<ReleaseForm busy={operation.isPending} onPublish={input => submit({ type: 'publish', release: input })} />
			{operation.isPending && (
				<Alert severity='info'>
					{operation.variables?.type === 'rollback' ? 'Восстанавливается выпуск…' : 'Файл читается и публикуется…'}
				</Alert>
			)}
			{operation.error && <Alert severity='error'>{operation.error.message}</Alert>}
			{release && (
				<Alert severity='success'>
					<Typography>
						{operation.variables?.type === 'rollback'
							? `Восстановлен выпуск ${release.source_release_id ?? operation.variables.releaseId}. Операция ${release.release_id}.`
							: `Опубликован выпуск ${release.release_id}.`}
					</Typography>
					<Typography variant='body2'>Цель: {release.target}</Typography>
					{release.file_count !== undefined && <Typography variant='body2'>Файлов: {release.file_count}</Typography>}
					{!!release.retention_purged_count && <Typography variant='body2'>Очищено архивов: {release.retention_purged_count}</Typography>}
					{release.code_library_id && (
						<Typography variant='body2'>
							{release.code_library_action === 'created' ? 'Создана карточка библиотеки' : 'Карточка библиотеки'} {release.code_library_id}
						</Typography>
					)}
					{release.kind === 'library' && (
						<Typography variant='body2'>Для применения нового кода перезагрузите службу WebSoft вручную в подходящее время.</Typography>
					)}
				</Alert>
			)}
			<ReleaseRegistry
				targets={targets.data ?? []}
				target={target}
				onTargetChange={setTarget}
				releases={registry.data ?? []}
				loading={targets.isFetching || registry.isFetching}
				error={targets.error ?? registry.error}
				busy={operation.isPending}
				onRefresh={() => {
					void targets.refetch()
					if (target) void registry.refetch()
				}}
				onRollback={releaseId => void submit({ type: 'rollback', releaseId })}
			/>
		</Stack>
	)
}
