export type PillarId = 'designed' | 'owned' | 'proven';

export type Pillar = {
  id: PillarId;
  label: string;
  line: string;
};

export declare const PILLARS: Pillar[];
