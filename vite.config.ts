import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import type { ConfigEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default ({ command }: ConfigEnv) => {
	const isDev = command === 'serve'
	return defineConfig({
		plugins: [react()],
		base: isDev ? '/_wt/adminTool/' : '/tools_for_admin/dist/',
		build: {
			rollupOptions: {
				output: {
					manualChunks(id) {
						if (!id.includes('node_modules')) return

						if (id.includes('xlsx')) return 'xlsx'
						if (id.includes('react-select')) return 'react-select'
						if (id.includes('@mui/x-data-grid')) return 'mui-data-grid'
						if (id.includes('rsuite')) return 'rsuite'
						if (id.includes('@tanstack/react-table')) return 'react-table'
						if (id.includes('@tanstack/react-query')) return 'tanstack-query'
						if (id.includes('@mui/') || id.includes('@emotion/')) return 'mui'
						if (
							id.includes('node_modules/react/') ||
							id.includes('node_modules/react-dom/') ||
							id.includes('node_modules/scheduler/')
						)
							return 'react'
						if (id.includes('notistack')) return 'notistack'
						if (id.includes('dayjs')) return 'dayjs'
						if (id.includes('react-icons')) return 'icons'

						return 'vendor'
					}
				}
			}
		},
		resolve: {
			alias: {
				'@': fileURLToPath(new URL('./src', import.meta.url))
			}
		},
		test: {
			environment: 'jsdom',
			setupFiles: './src/test/setup.ts',
			css: false
		}
	})
}
