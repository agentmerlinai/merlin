/* Every sentence the brand draws in MXenon, in one place. gen-brand lays them
   out; brand-type-extract turns them into outlines. A new string needs both a
   place here and `npm run brand:type`. */

export const BRAND_COPY = {
  title: 'Merlin',
  tagline: 'Keep your stack. Cut the bill. Cage the agent.',
} as const;

/* Weight is a brand decision: the wordmark is MXenon bold, taglines regular. */
export const BRAND_TYPE_CASES = [
  { text: BRAND_COPY.title, weight: 700 },
  { text: BRAND_COPY.tagline, weight: 400 },
] as const;
