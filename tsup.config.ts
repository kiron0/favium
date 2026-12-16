import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: ["./src/index.ts"],
    format: ["cjs", "esm"],
    dts: true,
    // Both builds write to dist concurrently.
    clean: ["!cli.js"],
    minify: "terser",
    target: "es2018",
    treeshake: true,
    esbuildOptions(options) {
      options.drop = ["console", "debugger"];
    },
  },
  {
    entry: { cli: "./src/cli/index.ts" },
    format: ["cjs"],
    platform: "node",
    target: "node22",
    external: ["@clack/prompts", "png-to-ico", "sharp"],
    banner: { js: "#!/usr/bin/env node" },
  },
]);
