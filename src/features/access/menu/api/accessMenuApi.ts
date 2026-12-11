import { apiRequest } from '@/shared/api/client'
import { ApiMethods, type MenuResponse } from '@/shared/api/types'

export function getAccessMenu(): Promise<MenuResponse[]> {
	return apiRequest<MenuResponse[]>({ apiMethod: ApiMethods.CHECK_USER_ROLE })
}
