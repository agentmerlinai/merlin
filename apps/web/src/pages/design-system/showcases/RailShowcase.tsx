import type { CSSProperties } from 'react';
import { RADIUS_STYLE_KEYS, RADIUS_STYLES } from '@merlin/theme/kits';
import { RailItem, RailList } from '@merlin/ui';

const SIZES = ['sm', 'md', 'lg'] as const;

export const railShowcase = {
  id: 'rail',
  title: 'Rail',
  description:
    'A numbered vertical rail. The marker shape follows the corner preset: circle, sharp square, or rounded square.',
  render: () => (
    <div className="ds-rail-demo">
      <div className="ds-rail-sizes">
        {SIZES.map((size) => (
          <RailList key={size} label={`${size} rail`} size={size}>
            <RailItem index={1}>The marker sits on the line.</RailItem>
            <RailItem index={2}>The text starts on the same track.</RailItem>
            <RailItem index={3}>The row grows; the marker stays on the first line.</RailItem>
          </RailList>
        ))}
      </div>
      <div className="ds-rail-presets">
        {RADIUS_STYLE_KEYS.map((key) => (
          <div
            className="ds-rail-preset"
            key={key}
            style={{ '--rail-marker-radius': RADIUS_STYLES[key].dot } as CSSProperties}
          >
            <code>{RADIUS_STYLES[key].label}</code>
            <RailList label={`${RADIUS_STYLES[key].label} corners`} size="md">
              <RailItem index={1}>The marker takes the preset shape.</RailItem>
              <RailItem index={2}>The line and the text stay on one axis.</RailItem>
            </RailList>
          </div>
        ))}
      </div>
    </div>
  ),
};
