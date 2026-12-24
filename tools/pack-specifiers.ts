/* tsc rewrites `.ts` specifiers in JS but leaves extensionless imports and all
   declaration specifiers alone. The tarball ships JS, so every relative
   specifier must name the runtime file. This is the one transform the publish
   build applies after tsc. */

const RELATIVE = /((?:\bfrom|\bimport)\s*\(?\s*['"])(\.[^'"]*?)(?=['"])/g;

/* Assets and already-runtime paths keep their extension. Declaration files are
   matched first so `.d.ts` never becomes `.d.js`. */
const KEEP = /\.(?:d\.(?:ts|mts|cts)|js|mjs|cjs|jsx|css|json|svg|png|jpe?g|gif|webp|avif|woff2?|ttf|otf|html|txt|md)$/;

const runtimePath = (specifier: string): string => {
  if (/\.d\.(?:ts|mts|cts)$/.test(specifier)) return specifier;
  if (specifier.endsWith('.tsx')) return `${specifier.slice(0, -4)}.js`;
  if (specifier.endsWith('.ts')) return `${specifier.slice(0, -3)}.js`;
  if (specifier.endsWith('.mts')) return `${specifier.slice(0, -4)}.mjs`;
  if (specifier.endsWith('.cts')) return `${specifier.slice(0, -4)}.cjs`;
  if (KEEP.test(specifier)) return specifier;
  return `${specifier}.js`;
};

export function rewriteSpecifiers(text: string): string {
  return text.replace(RELATIVE, (_match, head: string, specifier: string) =>
    `${head}${runtimePath(specifier)}`,
  );
}
