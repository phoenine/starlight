import { localWardrobe } from './scripts/localWardrobe.mjs';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [localWardrobe()],
  server: {
    port: 5173,
    open: false,
    watch: {
      ignored: ['**/*.tmpdir/**', '**/*.tmp', '**/.git/**'],
    },
  },
  build: {
    copyPublicDir: false,
    target: 'es2022',
  },
});
