import { chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    {
      name: "chmod-content-cli",
      closeBundle() {
        const cliPath = resolve(
          import.meta.dirname,
          "skills/confluence-codemode-content/scripts/content-cli.mjs",
        );
        if (existsSync(cliPath)) {
          chmodSync(cliPath, 0o755);
        }
      },
    },
  ],
  build: {
    target: "node22",
    outDir: "skills/confluence-codemode-content/scripts",
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: {
        "content-cli": resolve(import.meta.dirname, "scripts/content/content-cli.ts"),
      },
      formats: ["es"],
      fileName: () => "content-cli.mjs",
    },
    rolldownOptions: {
      external: [/^node:/],
      output: {
        banner: "#!/usr/bin/env node",
      },
    },
  },
});
