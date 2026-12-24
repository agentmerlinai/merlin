/* One compiled scene the probe reuses for the Illustration specimen and its
   part fixtures, so part values always match the drawing contract. The spec
   stays minimal: one focal hero, one support, one trailing artifact, and one
   link lane. */
import { compileIllustration } from '@merlin/ui';

export const PROBE_DRAWING = compileIllustration({
  id: 'probe',
  layout: 'focus',
  alt: 'A probe illustration.',
  figures: [
    { id: 'hero', figure: 'hero', title: 'Hero' },
    { id: 'support', figure: 'support', title: 'Support' },
    { id: 'artifact', figure: 'artifact', title: 'Artifact' },
  ],
  links: [
    { from: 'hero', to: 'support' },
    { from: 'support', to: 'artifact' },
  ],
});
