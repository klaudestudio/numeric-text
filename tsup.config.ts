import { defineConfig } from "tsup";
export default defineConfig({
  entry: ["src/index.ts", "src/core.ts", "src/element.ts", "src/react.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  minify: true,
  treeshake: true,
  splitting: false,
  target: "es2022",
  external: ["react"],
});
