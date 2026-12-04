import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Relative base: the page works under any GitHub Pages repository name.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'], testTimeout: 60000, hookTimeout: 60000 },
});
