import { CTAGroup } from '@merlin/ui';
import { readingOrder } from '../../../data/nav';

/* A CTA pair cannot be derived from a prop type, so the probe renders this
   specimen instead of inventing two actions. */
export default function CTAGroupSpecimen() {
  return (
    <CTAGroup
      primary={{ label: 'Open the docs', href: readingOrder()[0]?.href ?? '/' }}
      secondary={{ label: 'Read the surface', href: '/surface/' }}
    />
  );
}
