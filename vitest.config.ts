import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /\/lib\/pdfLoader(\.ts)?$/,
        replacement: path.resolve(__dirname, 'tests/pdfLoader.node.ts'),
      },
      {
        find: /^\.\/pdfLoader$/,
        replacement: path.resolve(__dirname, 'tests/pdfLoader.node.ts'),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    globals: true,
    testTimeout: 15000,
  },
});
