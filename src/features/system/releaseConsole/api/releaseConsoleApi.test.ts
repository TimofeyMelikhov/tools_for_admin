import { afterEach, describe, expect, it, vi } from 'vitest'

import { apiRequest } from '@/shared/api/client'
import { ApiMethods } from '@/shared/api/types'
import { getAccessMenu } from '@/features/access/menu/api/accessMenuApi'

import { listReleases, listReleaseTargets, publishRelease, rollbackRelease } from './releaseConsoleApi'

vi.mock('@/shared/config', () => ({
	BASE_SERVER_PATH: '/custom_web_template.html',
	BASE_URL_OBJECT_ID: '1234567890123456789'
}))
vi.mock('@/shared/api/client', () => ({ apiRequest: vi.fn() }))

function response(data: object, ok = true) {
	return { ok, json: async () => data }
}

afterEach(() => {
	vi.unstubAllGlobals()
	vi.resetAllMocks()
})

describe('консоль релизов', () => {
	it('получает меню разделов от основного API без второго запроса доступа', async () => {
		const menu = [{ id: 5, title: 'Управление системой', route: '/systemManagement' }]
		vi.mocked(apiRequest).mockResolvedValue(menu)
		const fetch = vi.fn()
		vi.stubGlobal('fetch', fetch)

		expect(await getAccessMenu()).toEqual(menu)
		expect(apiRequest).toHaveBeenCalledExactlyOnceWith({ apiMethod: ApiMethods.CHECK_USER_ROLE })
		expect(fetch).not.toHaveBeenCalled()
	})

	it('запрашивает список целей и историю только выбранной цели у основного API', async () => {
		const target = { kind: 'library', target_code: 'my_project' } as const
		const fetch = vi.fn()
			.mockResolvedValueOnce(response({ success: true, targets: [target] }))
			.mockResolvedValueOnce(response({ success: true, releases: [] }))
		vi.stubGlobal('fetch', fetch)

		expect(await listReleaseTargets()).toEqual([target])
		expect(await listReleases(target)).toEqual([])
		const request = expect.objectContaining({
			method: 'POST',
			credentials: 'same-origin',
			headers: expect.objectContaining({ 'X-Requested-With': 'ProjectReleaseConsole' })
		})
		expect(fetch).toHaveBeenNthCalledWith(
			1, '/custom_web_template.html?object_id=1234567890123456789&method=list_release_targets', request
		)
		expect(fetch).toHaveBeenNthCalledWith(
			2, '/custom_web_template.html?object_id=1234567890123456789&method=list_releases&kind=library&target_code=my_project', request
		)
	})

	it('передаёт ZIP, JS и подтверждённый откат по прежнему контракту', async () => {
		const fetch = vi.fn().mockResolvedValue(response({ success: true, release: { release_id: '10_20' } }))
		vi.stubGlobal('fetch', fetch)

		await publishRelease({ kind: 'web_project', file: new File(['abc'], 'project.zip'), comment: '  Веб-сборка  ' })
		await publishRelease({ kind: 'library', file: new File(['abc'], 'lib.js'), comment: 'Библиотека' })
		await rollbackRelease('10_20')

		expect(fetch.mock.calls.map(([url, request]) => [String(url).split('method=')[1], JSON.parse(request.body)])).toEqual([
			['release_project', { file_name: 'project.zip', file_base64: 'YWJj', comment: 'Веб-сборка', confirmed: true }],
			['release_library', { file_name: 'lib.js', file_base64: 'YWJj', comment: 'Библиотека', confirmed: true }],
			['rollback_release', { release_id: '10_20', confirmed: true }]
		])
	})

	it('показывает сообщение API об ошибке реестра', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ success: false, message: 'Доступ запрещён.' }, false)))

		await expect(listReleases({ kind: 'web_project', target_code: 'my_project' })).rejects.toThrow('Доступ запрещён.')
	})
})
