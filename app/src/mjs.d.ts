// Types for the plain .mjs modules that tests and the Vite config import.
declare module "@cloud-engine-analytics/shared/fixtures/errors.mjs" {
  export function errorExamples(): { title: string; text: string; methods: string; message: string }[];
  export function trapText(title: string): string;
}

declare module "@cloud-engine-analytics/shared/paths.mjs" {
  export const sharedDir: string;
  export const stylesDir: string;
  export const fontsDir: string;
  export const uiDir: string;
}
