export type TierId = 'blocks' | 'structures' | 'compositions';

export type Tier = {
  id: TierId;
  label: string;
  lead: string;
  detail: string;
  href: string;
};

export declare const TIERS: Tier[];
