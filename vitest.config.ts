import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "tests/foundational/security/**/*.test.ts",
      "tests/foundational/yjs/**/*.test.ts",
      "tests/foundational/ai/**/*.test.ts",
      "tests/foundational/export/**/*.test.ts",
      "tests/foundational/runtimes/**/*.test.ts",
    ],
    environment: "happy-dom",
  },
});
