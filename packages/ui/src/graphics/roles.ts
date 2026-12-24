/* Shared graphics role vocabulary. Diagrams and charts each own their meaning;
   both implement this base contract so channels and labels stay one system. */
export const GRAPHICS_CHANNELS = ['solid', 'dashed', 'dotted'] as const;
export type GraphicsChannel = (typeof GRAPHICS_CHANNELS)[number];

export type GraphicsRoleConfig = {
  readonly label?: string;
  readonly channel: GraphicsChannel;
};
