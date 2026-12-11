import { BASE_SERVER_PATH, BASE_URL_OBJECT_ID } from '@/shared/config'

import type { PublishRelease, ReleaseDelivery, ReleaseRecord, ReleaseTarget } from '../model/types'

type ReleaseMethod = 'list_release_targets' | 'list_releases' | 'release_project' | 'release_library' | 'rollback_release'
type ReleaseResponse = { success: true }
type ErrorResponse = { success: false; message?: string }

async function requestRelease<T extends ReleaseResponse>(method: ReleaseMethod, body: object = {}, query: Record<string, string> = {}): Promise<T> {
	if (!BASE_SERVER_PATH || !BASE_URL_OBJECT_ID) {
		throw new Error('В настройках приложения указан неполный адрес API инструментов.')
	}

	const params = new URLSearchParams({ object_id: BASE_URL_OBJECT_ID, method, ...query })
	const response = await fetch(`${BASE_SERVER_PATH}?${params}`, {
		method: 'POST',
		credentials: 'same-origin',
		headers: {
			'Content-Type': 'application/json',
			'X-Requested-With': 'ProjectReleaseConsole'
		},
		body: JSON.stringify(body)
	})
	const payload: T | ErrorResponse | null = await response.json().catch(() => null)

	if (!response.ok || payload?.success !== true) {
		throw new Error(payload?.success === false && payload.message
			? payload.message
			: 'Сервер консоли вернул некорректный ответ.')
	}
	return payload
}

export async function listReleaseTargets(): Promise<ReleaseTarget[]> {
	const payload = await requestRelease<ReleaseResponse & { targets: ReleaseTarget[] }>('list_release_targets')
	if (!Array.isArray(payload.targets)) throw new Error('Сервер вернул некорректный список проектов и библиотек.')
	return payload.targets
}

export async function listReleases(target: ReleaseTarget): Promise<ReleaseRecord[]> {
	const payload = await requestRelease<ReleaseResponse & { releases: ReleaseRecord[] }>('list_releases', {}, target)
	if (!Array.isArray(payload.releases)) throw new Error('Сервер вернул некорректный реестр выпусков.')
	return payload.releases
}

function readFileAsBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
		reader.onerror = () => reject(new Error('Не удалось прочитать файл выпуска.'))
		reader.onabort = () => reject(new Error('Чтение файла выпуска прервано.'))
		reader.readAsDataURL(file)
	})
}

export async function publishRelease(input: PublishRelease): Promise<ReleaseDelivery> {
	const method = input.kind === 'web_project' ? 'release_project' : 'release_library'
	const { release } = await requestRelease<ReleaseResponse & { release: ReleaseDelivery }>(method, {
		file_name: input.file.name,
		file_base64: await readFileAsBase64(input.file),
		comment: input.comment.trim(),
		confirmed: true
	})
	return release
}

export async function rollbackRelease(releaseId: string): Promise<ReleaseDelivery> {
	const { release } = await requestRelease<ReleaseResponse & { release: ReleaseDelivery }>('rollback_release', {
		release_id: releaseId,
		confirmed: true
	})
	return release
}
