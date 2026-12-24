import { CTAGroup } from '@merlin/ui';

/* A CTA pair cannot be derived from a prop type, so the probe renders this
   specimen instead of inventing two actions. */
export default function CTAGroupSpecimen() {
  return (
    <CTAGroup
      primary={{ label: 'Open the docs', href: '/docs/' }}
      secondary={{ label: 'Read the surface', href: '/surface/' }}
    />
  );
}
