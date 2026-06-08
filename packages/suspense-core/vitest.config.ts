import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@sledge/use': path.resolve(__dirname, '../use-from-scratch/src/index.ts'),
    },
  },
});
