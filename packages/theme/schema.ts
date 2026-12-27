/* The JSON schema is a generated artifact, not a second registry. Axis shapes
   come from `axis-spec.ts`, so a new axis reaches the schema without a hand
   edit. */

import { AXIS_SPEC, ENGINE_INPUTS } from './axis-spec.ts';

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
      ...axisProperties,
    },
  };
}
