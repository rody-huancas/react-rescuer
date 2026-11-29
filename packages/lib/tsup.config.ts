/// <reference types="node" />

import { defineConfig, type Options } from "tsup";

/*
export default defineConfig({
  tsconfig: "tsconfig.build.json",
  entry   : {
    index        : "src/core/index.ts",
    hooks        : "src/hooks/index.ts",
    hoc          : "src/hoc/index.ts",
    observability: "src/observability/index.ts",
    recovery     : "src/recovery/index.ts",
    testing      : "src/testing/index.ts",
  },
  format   : ["esm", "cjs"],
  dts      : true,
  splitting: false,
  sourcemap: true,
  clean    : true,
  external : ["react", "react-dom"],
  // No define on process.env.NODE_ENV: the consumer's bundler/runtime decides (DevOverlay is resolved at runtime).
  // esbuildOptions(options) {
  //   options.define = {
  //     "process.env.NODE_ENV": JSON.stringify(
  //       process.env.NODE_ENV ?? "production",
  //     ),
  //   };
  // },
});
*/

// Entries that use React client APIs (state, effects, class components, context).
const clientEntries = {
  index  : "src/core/index.ts",
  hooks  : "src/hooks/index.ts",
  hoc    : "src/hoc/index.ts",
  testing: "src/testing/index.ts",
} as const;

// Plain logic, safe to import from React Server Components.
const sharedEntries = {
  observability: "src/observability/index.ts",
  recovery     : "src/recovery/index.ts",
} as const;

const base: Options = {
  tsconfig : "tsconfig.build.json",
  format   : ["esm", "cjs"],
  dts      : true,
  splitting: false,
  sourcemap: true,
  // Must stay off: the two configs build in parallel and tsup's clean wipes the whole outDir
  // (and all .d.ts files), deleting the other config's output. `pnpm build` empties dist first.
  clean    : false,
  external : ["react", "react-dom"],
  // No define on process.env.NODE_ENV: the consumer's bundler/runtime decides (DevOverlay is resolved at runtime).
};

export default defineConfig([
  {
    ...base,
    entry : clientEntries,
    // Added after bundling, so esbuild can't drop it; first statement in both esm and cjs.
    banner: { js: '"use client";' },
  },
  {
    ...base,
    entry: sharedEntries,
  },
]);
