import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Does each test process's one-time start-up work before the tests, so it is not counted
    // against the first test of every file. See test/warm-up.ts.
    setupFiles: ["./test/warm-up.ts"],
  },
});
