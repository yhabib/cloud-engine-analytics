/**
 * esbuild plugin for the unbundled ui modules: shared/ui/*.ts import each other
 * as "./x.ts" (the type check and the Node tests need that), but the build
 * emits x.js. Rewrite those relative specifiers to ".js" and keep them external,
 * so each output file holds only its own module.
 * @type {import("esbuild").Plugin}
 */
export const rewriteTsImports = {
  name: "rewrite-ts-imports",
  setup(build) {
    build.onResolve({ filter: /^\.\.?\/.*\.ts$/ }, (args) => {
      if (args.kind === "entry-point") return undefined;
      return { path: args.path.replace(/\.ts$/, ".js"), external: true };
    });
  },
};
