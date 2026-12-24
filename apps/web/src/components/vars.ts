import type { CSSProperties } from 'react';

/* React types do not accept custom properties in a plain object. The page owns
   its geometry through --n/--x/--s style variables; the index signature already
   matches React's custom-property allowance. */
export const vars = (value: Record<string, string | number>): CSSProperties => value;
