import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { delivery } from './build/delivery.ts'

// `vite build --mode single` inlines everything into one HTML file for easy sharing.
export default defineConfig(({ mode }) => ({
  plugins: [...(mode === 'single' ? [react(), viteSingleFile()] : [react()]), ...delivery(mode)],
  build: mode === 'single' ? { outDir: 'dist-single' } : undefined,
}))
