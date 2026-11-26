import { Button } from '@mui/material'
import { MdDownload } from 'react-icons/md'

type Props = {
	assetName: string
	fileName: string
}

export const ExcelTemplateDownloadButton = ({ assetName, fileName }: Props) => (
	<Button
		component='a'
		download={fileName}
		href={`${import.meta.env.BASE_URL}${assetName}`}
		size='small'
		startIcon={<MdDownload />}
		variant='outlined'
	>
		Скачать шаблон
	</Button>
)
