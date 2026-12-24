import { useState } from 'react';
import { Button, Icon, Tabs, type TabsSide } from '@merlin/ui';

/* The live specimen for the Tabs page. It is one state (the side) plus two
   controls (the live selection and the narrow rail), so the reader can prove
   the four placements, the panel swap, and the compact rail in place. Both
   instances live in the island, so neither is a dead server render. */

const SIDES: readonly TabsSide[] = ['top', 'right', 'bottom', 'left'];

const ITEMS = [
  { id: 'tokens', label: 'Tokens' },
  { id: 'parts', label: 'Parts' },
  { id: 'pages', label: 'Pages' },
];

const RAIL = [
  { id: 'today', label: 'Today', icon: <Icon name="list-numbers" /> },
  { id: 'week', label: 'Week', icon: <Icon name="frame-corners" /> },
  { id: 'search', label: 'Search', icon: <Icon name="scroll" /> },
];

const PANELS: Record<string, string> = {
  tokens: 'Every value resolves from one place. The strip paints a role ink and a role fill; it never names a colour.',
  parts: 'One recipe per control. The strip owns its poses and its seam; the caller owns the surface and the panel.',
  pages: 'The strip is placed by the page. A narrow container narrows a vertical rail instead of flipping the axis.',
};

export function TabsDemo() {
  const [side, setSide] = useState<TabsSide>('top');
  const [selected, setSelected] = useState('tokens');

  return (
    <div className="ds-stack">
      <div className="ds-row" role="group" aria-label="Side">
        {SIDES.map((value) => (
          <Button
            key={value}
            variant="outline"
            size="sm"
            type="button"
            aria-pressed={side === value}
            onClick={() => { setSide(value); }}
          >
            {value}
          </Button>
        ))}
      </div>
      <Tabs id="tabs-demo" items={ITEMS} label="Layers" side={side} value={selected} onValueChange={setSelected}>
        <div className="ds-tabs-panel">
          <p className="ds-tabs-copy">{PANELS[selected]}</p>
        </div>
      </Tabs>
      <div className="ds-tabs-narrow">
        <Tabs id="tabs-rail" items={RAIL} label="Narrow rail" side="left" defaultValue="week">
          <div className="ds-tabs-panel">
            <p className="ds-tabs-copy">A narrow slot. The rail keeps its vertical axis, the labels wrap, and the marker stays on the panel edge.</p>
          </div>
        </Tabs>
      </div>
    </div>
  );
}
