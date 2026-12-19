import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

const __dirname = dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [svelte()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        editcraft: resolve(__dirname, 'editcraft/index.html'),
        editsurf: resolve(__dirname, 'editsurf/index.html'),
        editclash: resolve(__dirname, 'editclash/index.html'),
      },
    },
  },
})
