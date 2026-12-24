/* The JSON schema is a generated artifact, not a second registry. Axis shapes
   come from `axis-spec.ts`; the pack list comes from the pack registry. A new
   axis or pack therefore reaches the schema without a hand edit. */

import { AXIS_SPEC, ENGINE_INPUTS } from './axis-spec.ts';
import { PACK_KEYS } from './packs/index.ts';

const axisProperties = Object.fromEntries(AXIS_SPEC.map((axis) => [axis.key, axis.jsonSchema]));

export function themeSchema(): Record<string, unknown> {
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $id: 'https://merlin.dev/theme/schema.json',
    title: 'Merlin Theme',
    type: 'object',
    additionalProperties: false,
    properties: {
      ...ENGINE_INPUTS,
      pack: { ...(ENGINE_INPUTS['pack'] ?? {}), enum: [...PACK_KEYS] },
      ...axisProperties,
    },
  };
}
