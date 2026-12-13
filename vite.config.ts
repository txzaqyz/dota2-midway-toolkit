import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { graph } from './src/midway-view.ts'
import { buildSearchKeys } from './src/search.ts'
import { items as commandItems } from './src/console-items.ts'

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    watch: { ignored: ['**/.dota-source/**'] },
  },
  define: {
    __EQUIPMENT_KEYS__: JSON.stringify(buildSearchKeys([...graph.items.values()])),
    __CONSOLE_KEYS__: JSON.stringify(buildSearchKeys([...commandItems.values()])),
  },
})
