export type SpacingRole = {
  role: string;
  property: string;
  tokens: string;
};

export const DESIGN_RULES: {
  'spacing.roles': { statement: string; roles: SpacingRole[] };
  'spacing.proximity': { statement: string; floor: number; bound: string };
  'disclosure.anchor': { statement: string; bound: string };
  'motion.reveal': { statement: string; bound: string };
};
