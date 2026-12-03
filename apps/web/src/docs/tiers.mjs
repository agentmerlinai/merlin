/* Authored tier copy. Membership is not here: a component joins a tier through
   `contract.docs.tier`, and the route generator reads that field. This array
   only names the three levels and the sentence each one needs. */
export const TIERS = [
  {
    id: 'blocks',
    label: 'Blocks',
    lead: 'The pieces you place.',
    detail: 'One decision each.',
  },
  {
    id: 'structures',
    label: 'Structures',
    lead: 'The pieces that arrange content.',
    detail: 'They compose blocks.',
  },
  {
    id: 'compositions',
    label: 'Compositions',
    lead: 'The pieces that assemble a job.',
    detail: 'They compose blocks and structures.',
  },
].map((tier) => ({ ...tier, href: `/design-system/components/${tier.id}/` }));
