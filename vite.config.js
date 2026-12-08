import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        assetFileNames: ({ names }) => names.includes('jbig2_nowasm_fallback.js')
          ? 'assets/pdfjs/jbig2_nowasm_fallback.js'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    // Browser checks write large downloads here; Windows can lock those files.
    watch: { ignored: ['**/.tmp/**'] },
  },
})
