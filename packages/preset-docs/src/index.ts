/* The design-system docs preset. It projects a page kind to its section list.
   The site supplies the authored maps; the preset owns the routing vocabulary
   (story, catalog, reference, surface pages) that a docs site shares. */

import { kebab } from '@merlin/ui/contract';
import { tierMembers, type Model, type Route, type ReferenceDomain, type SectionRef } from '@merlin/site';

export type DocsPresetConfig = {
  referenceDomains: readonly ReferenceDomain[];
  componentSections: readonly SectionRef[];
  storySections: readonly SectionRef[];
  surfaceSections: Readonly<Record<string, readonly SectionRef[]>>;
};

export type DocsSections = (route: Route, model: Model) => readonly SectionRef[];

export function docsPreset(config: DocsPresetConfig): DocsSections {
  return (route, model) => {
    switch (route.kind) {
      case 'story':
        return config.storySections;
      case 'reference':
        return config.referenceDomains.map(({ id, label }) => ({ id, label }));
      case 'reference-domain': {
        const domain = config.referenceDomains.find((entry) => entry.id === route.params?.['domain']);
        return domain?.sections ?? [];
      }
      case 'catalog-tier': {
        const tier = route.params?.['tier'];
        return tier === undefined
          ? []
          : tierMembers(model, tier).map((component) => ({ id: kebab(component.name), label: component.name }));
      }
      case 'catalog-component':
        return config.componentSections;
      default:
        return config.surfaceSections[route.kind] ?? [];
    }
  };
}
