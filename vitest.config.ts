import { defineConfig } from 'vitest/config';

// Windows CI runners spawn git slowly; the default 5s timeout is too tight there.
export default defineConfig({ test: { testTimeout: 30_000 } });
