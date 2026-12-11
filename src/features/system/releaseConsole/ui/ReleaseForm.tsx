import { type FormEvent, useRef, useState } from 'react'

import {
	Box, Button, Checkbox, FormControl, FormControlLabel, FormHelperText,
	FormLabel, Paper, Radio, RadioGroup, Stack, TextField, Typography
} from '@mui/material'

import type { PublishRelease, ReleaseKind } from '../model/types'

const maxFileSize = 25 * 1024 * 1024

type Props = {
	busy: boolean
	onPublish: (input: PublishRelease) => Promise<boolean>
}

export function ReleaseForm({ busy, onPublish }: Props) {
	const [kind, setKind] = useState<ReleaseKind>('web_project')
	const [file, setFile] = useState<File>()
	const [comment, setComment] = useState('')
	const [confirmed, setConfirmed] = useState(false)
	const fileInput = useRef<HTMLInputElement>(null)
	const extension = kind === 'web_project' ? '.zip' : '.js'
	let fileError = ''

	if (file && !file.name.toLowerCase().endsWith(extension)) {
		fileError = `Выберите файл формата ${extension}.`
	} else if (file && (file.size < 1 || file.size > maxFileSize)) {
		fileError = 'Размер файла должен быть от 1 байта до 25 МБ.'
	}

	const resetFile = () => {
		setFile(undefined)
		setConfirmed(false)
		if (fileInput.current) fileInput.current.value = ''
	}

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()
		if (busy || !file || fileError || !comment.trim() || !confirmed) return

		if (await onPublish({ kind, file, comment })) {
			setComment('')
			resetFile()
		}
	}

	return (
		<Paper component='form' variant='outlined' onSubmit={submit} sx={{ p: { xs: 2, sm: 3 } }}>
			<Stack spacing={2.25}>
				<Typography component='h3' variant='h6'>Публикация</Typography>
				<FormControl disabled={busy}>
					<FormLabel id='release-kind-label'>Тип выпуска</FormLabel>
					<RadioGroup
						row
						name='release-kind'
						aria-labelledby='release-kind-label'
						value={kind}
						onChange={(_, value) => {
							setKind(value === 'library' ? 'library' : 'web_project')
							resetFile()
						}}
					>
						<FormControlLabel value='web_project' control={<Radio />} label='Веб-проект' />
						<FormControlLabel value='library' control={<Radio />} label='Библиотека программного кода' />
					</RadioGroup>
				</FormControl>
				<FormControl error={!!fileError}>
					<FormLabel htmlFor='release-file'>Файл выпуска</FormLabel>
					<Box
						component='input'
						id='release-file'
						type='file'
						ref={fileInput}
						accept={extension}
						disabled={busy}
						aria-describedby='release-file-help'
						aria-invalid={!!fileError}
						sx={{ maxWidth: '100%', mt: 0.75, font: 'inherit' }}
						onChange={event => {
							setFile(event.currentTarget.files?.[0])
							setConfirmed(false)
						}}
					/>
					<FormHelperText id='release-file-help' sx={{ mx: 0 }}>
						{fileError || (kind === 'web_project'
							? 'ZIP с одной корневой папкой проекта. Имя папки задаёт каталог публикации. До 25 МБ.'
							: 'Один JS-файл до 25 МБ. Имя файла задаёт код библиотеки в WebSoft.')}
					</FormHelperText>
				</FormControl>
				<TextField
					label='Что изменилось в выпуске'
					value={comment}
					onChange={event => setComment(event.target.value)}
					multiline
					minRows={3}
					required
					disabled={busy}
				/>
				<FormControlLabel
					control={<Checkbox checked={confirmed} onChange={(_, value) => setConfirmed(value)} disabled={busy} />}
					label='Подтверждаю публикацию выбранного файла на сервере'
				/>
				<Box>
					<Button type='submit' variant='contained' disabled={busy || !file || !!fileError || !comment.trim() || !confirmed}>
						Опубликовать
					</Button>
				</Box>
			</Stack>
		</Paper>
	)
}
