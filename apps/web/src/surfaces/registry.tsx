import { createSurfaceComponents } from '@merlin/surface';
import { ThemeLab } from '../islands/theme-lab/ThemeLab.tsx';
import { siteHref } from '../data/site.ts';
import { BRAND_VIEWS } from './brand-views.tsx';
import { SPECIMENS } from '../pages/design-system/specimens/index.tsx';
import { DIAGRAMS } from '../diagrams/generated/registry';
import { CodeSample } from './CodeSample.tsx';

/* The app binding. The surface package owns the catalog and the renderer; this
   module supplies the policies the catalog cannot know: the base path, the
   compiled diagram geometry, the registered specimens, the brand packs, and
   the in-content island host. */
const renderSpecimen = (id: string) => {
  const specimen = SPECIMENS[id];
  if (!specimen) throw new Error(`surface: no specimen "${id}"`);
  return specimen();
};

export const components = createSurfaceComponents({
  href: siteHref,
  diagram: (id) => DIAGRAMS[id],
  specimen: renderSpecimen,
  brand: (pack) => BRAND_VIEWS[pack],
  codeBlock: (props) => <CodeSample {...props} />,
  mount: (island) => (
    <div data-island={island}>
      {island === 'lab' ? <ThemeLab /> : null}
    </div>
  ),
});
