import { defineConfig } from 'vite';

// Relative base so one build works at "/" and at a GitHub Pages subpath
// (e.g. override with BASE_PATH=/chillwave-road/ npm run build if needed).
export default defineConfig({
  base: process.env.BASE_PATH || './',
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});