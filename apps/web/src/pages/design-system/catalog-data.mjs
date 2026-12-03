/* Component guidance is authored next to the component, in its contract.json.
   This module only reshapes the generated model; there is no second copy. */

import model from '@merlin/docs-model/model.json' with { type: 'json' };

const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

export const DETAILS = Object.fromEntries(
  model.components.map((component) => {
    const docs = component.contract?.docs;
    if (!docs) throw new Error(`catalog: ${component.name} is missing contract.docs`);
    return [kebab(component.name), docs];
  }),
);
