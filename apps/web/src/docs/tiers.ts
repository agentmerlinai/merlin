/* Authored tier copy. Membership is not here: a component joins a tier through
   `contract.docs.tier`, and the route generator reads that field. This array
   only names the levels and the sentence each one needs. */

export type TierId = 'blocks' | 'structures' | 'compositions' | 'page';

export type Tier = {
  id: TierId;
  label: string;
  lead: string;
  detail: string;
  href: string;
};

const SEEDS: Omit<Tier, 'href'>[] = [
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
  {
    id: 'page',
    label: 'Page',
    lead: 'The pieces that open and frame a surface.',
    detail: 'They carry the page outline, the prose, the claims, the actions, and the art.',
  },
];

export const TIERS: Tier[] = SEEDS.map((tier) => ({
  ...tier,
  href: `/design-system/components/${tier.id}/`,
}));
