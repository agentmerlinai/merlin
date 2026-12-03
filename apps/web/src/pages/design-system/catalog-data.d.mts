export type Detail = {
  tier: 'blocks' | 'structures' | 'compositions';
  order: number;
  when: string;
  instead?: string;
  a11y: string;
  related: string[];
};

export declare const DETAILS: Record<string, Detail>;
