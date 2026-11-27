import { defineConfig } from "vite-plus"

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  pack: {
    entry: "lib/index.ts",
    deps: {
      // tsdown <0.23 compatibility: resolve external dependency subpaths.
      // Remove to preserve subpath imports as written (the new default).
      // https://tsdown.dev/options/dependencies#deps-resolvedepsubpath
      resolveDepSubpath: true,
    },
    dts: {
      generator: "tsgo",
    },
    exports: true,
    // validate the published package: package.json fields, and types resolution
    publint: true,
    attw: { profile: "esm-only", level: "error" },
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
    overrides: [
      // library code must not log to the consumer apps' console
      { files: ["lib/**"], rules: { "no-console": "error" } },
    ],
  },
  fmt: {
    semi: false,
  },
})
