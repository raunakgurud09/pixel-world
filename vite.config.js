import { defineConfig } from 'vite';

export default defineConfig({
  base: './',               // relative paths so the build works on GitHub Pages too
  worker: { format: 'es' }, // our chunk worker uses ES module imports
});
