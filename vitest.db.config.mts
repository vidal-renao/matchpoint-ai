import { defineConfig } from 'vitest/config';

// Database-level tests (RLS, grants, triggers). They need a PostgreSQL instance
// prepared by tests/db/setup-test-db.sh and TEST_DATABASE_URL pointing to it.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/db/**/*.test.ts'],
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
