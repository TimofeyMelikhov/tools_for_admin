export type ReleaseKind = 'web_project' | 'library'

export type ReleaseRecord = {
	release_id: string
	entry_type: 'release' | 'rollback'
	operation_type?: 'update' | 'publish' | 'rollback'
	source_release_id?: string
	kind: ReleaseKind
	created_at?: string
	source_file?: string
	comment?: string
	target_code: string
	registry_object_id?: string
	code_library_id?: string
	file_count?: number
	artifact_status?: string
	artifact_deleted_at?: string
	is_current: boolean
	can_rollback: boolean
}

export type ReleaseTarget = Pick<ReleaseRecord, 'kind' | 'target_code'>

export type ReleaseDelivery = {
	release_id: string
	source_release_id?: string
	kind: ReleaseKind
	target: string
	file_count?: number
	code_library_id?: string
	code_library_action?: string
	retention_purged_count?: number
}

export type PublishRelease = { kind: ReleaseKind; file: File; comment: string }

export type ReleaseOperation =
	| { type: 'publish'; release: PublishRelease }
	| { type: 'rollback'; releaseId: string }
