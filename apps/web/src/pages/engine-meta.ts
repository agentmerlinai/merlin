export type EngineSectionMeta = { id: string; label: string };

export const ENGINE_SECTIONS: EngineSectionMeta[] = [
  { id: 'gap', label: 'The claim' },
  { id: 'model', label: 'One model' },
  { id: 'gates', label: 'The gates' },
];

export const ENGINE_CONTRACTS_SECTIONS: EngineSectionMeta[] = [
  { id: 'protocol', label: 'Protocol' },
  { id: 'schemas', label: 'Schemas' },
  { id: 'transport', label: 'Transport' },
];

export const ENGINE_PROVIDERS_SECTIONS: EngineSectionMeta[] = [
  { id: 'boundary', label: 'The boundary' },
  { id: 'capabilities', label: 'Capabilities' },
  { id: 'languages', label: 'Languages' },
  { id: 'active', label: 'Active providers' },
];

export const ENGINE_RENDERERS_SECTIONS: EngineSectionMeta[] = [
  { id: 'inputs', label: 'Inputs' },
  { id: 'law', label: 'Conformance' },
  { id: 'limits', label: 'Limits' },
];

export const ENGINE_REFERENCE_SECTIONS: EngineSectionMeta[] = [
  { id: 'packages', label: 'Packages' },
  { id: 'envelope', label: 'Model envelope' },
  { id: 'provenance', label: 'Provenance' },
];
