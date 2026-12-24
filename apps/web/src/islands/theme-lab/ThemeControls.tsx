import { useMemo, useState } from 'react';
import { Button, Cluster, Icon, Select, Slider } from '@merlin/ui';
import { DENSITY_RANGE } from '@merlin/theme/axes';
import { PACK_KEYS, THEME_PACKS } from '@merlin/theme/packs';
import { toThemeConfig } from '@merlin/theme/brand';
import { computeTheme } from '@merlin/theme/tokens';
import {
  CHROMA_VIEWS,
  KIT_VIEWS,
  PRESET_VIEWS,
  RADIUS_VIEWS,
  STATE_VIEWS,
  TYPE_VIEWS,
  type BlockView,
  type PresetView,
} from './options';
import {
  exportBrand,
  importBrand,
  patchAxis,
  resetTheme,
  selectIconKit,
  selectPack,
  selectPreset,
  selectRadius,
  setHues,
  useThemeRejection,
  useThemeStudio,
} from './store';

const roles = ['error', 'warning', 'success'] as const;

/* The engine resolves these blocks, so the control reads the value the page
   paints. The engine types them loosely; this is the one place that names the
   shape the lab moves. */
type Resolved = {
  sizing: { density: number };
  chroma: Record<string, number>;
  states: Record<string, number>;
};


/* The design-system page's full control set. The home kit section composes
   the same store and option lists in its own layout; this file keeps one
   control set for the reference page, with native ranges and buttons. */
export function ThemeControls() {
  const state = useThemeStudio();
  /* The store keeps the brand that painted and names the change it refused, so
     the lab can say why a dial snapped back instead of looking broken. */
  const refusal = useThemeRejection();
  const config = useMemo(() => toThemeConfig(state), [state]);
  const theme = useMemo(() => computeTheme(config), [config]);
  const { sizing, chroma, states } = theme as unknown as Resolved;

  const usePreset = (view: PresetView) => {
    setHues({ primaryHue: view.target.primaryHue, accentHue: view.target.accentHue });
  };

  /* The JSON seam is the escape hatch for every axis the lab has no control
     for. The store validates a paste whole, so a bad record never half-applies. */
  const [draft, setDraft] = useState('');
  const [jsonError, setJsonError] = useState('');
  const runExport = () => {
    setDraft(exportBrand());
    setJsonError('');
  };
  const runCopy = async () => {
    try {
      await navigator.clipboard.writeText(draft || exportBrand());
      setJsonError('');
    } catch {
      setJsonError('copy failed: the clipboard is not available here');
    }
  };
  const runImport = () => {
    try {
      importBrand(draft);
      setJsonError('');
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="theme-controls">
      <div className="kit-row" role="group" aria-label="Theme pack">
        <span className="kit-name">Packs</span>
        <div className="kit-choices">
          {PACK_KEYS.map((id) => (
            <Button
              key={id}
              variant="outline"
              size="sm"
              type="button"
              data-pack={id}
              aria-pressed={state.pack === id}
              title={`Start from the ${THEME_PACKS[id].label} pack`}
              onClick={() => { selectPack(id); }}
            >
              {THEME_PACKS[id].label}
            </Button>
          ))}
        </div>
      </div>

      <div className="presets" role="group" aria-label="Colour presets">
        {PRESET_VIEWS.map((view) => (
          <Button
            key={view.key}
            variant="outline"
            size="sm"
            type="button"
            data-preset={view.key}
            aria-pressed={
              view.target.primaryHue === config.primaryHue && view.target.accentHue === config.accentHue
            }
            title={view.target.snapped ? `Snapped to ${view.target.primaryHue}° / ${view.target.accentHue}°` : undefined}
            onClick={() => { usePreset(view); }}
          >
            <span className="swatch-pair" aria-hidden="true">
              <span style={{ background: view.primary }} />
              <span style={{ background: view.accent }} />
            </span>
            {view.label}
          </Button>
        ))}
      </div>

      <Cluster gap="normal" className="lab-sliders">
        <Slider
          id="primary-hue"
          label="Primary hue"
          swatch="primary"
          value={config.primaryHue}
          display={`${config.primaryHue}°`}
          min={0}
          max={360}
          step={1}
          ariaText={`${config.primaryHue} degrees`}
          onChange={(value) => { setHues({ primaryHue: value, accentHue: config.accentHue }); }}
        />
        <Slider
          id="accent-hue"
          label="Accent hue"
          swatch="accent"
          value={config.accentHue}
          display={`${config.accentHue}°`}
          min={0}
          max={360}
          step={1}
          ariaText={`${config.accentHue} degrees`}
          onChange={(value) => { setHues({ primaryHue: config.primaryHue, accentHue: value }); }}
        />
        <Slider
          id="lab-density"
          label="Density"
          value={sizing.density}
          display={`${sizing.density}×`}
          min={DENSITY_RANGE[0]}
          max={DENSITY_RANGE[1]}
          step={0.05}
          ariaText={`${sizing.density} times`}
          onChange={(value) => { patchAxis('sizing', { density: value }); }}
        />
      </Cluster>

      <label className="typeface" htmlFor="typeface">
        <span className="typeface-name">Typeface</span>
        <Select
          id="typeface"
          value={config.families.preset}
          onChange={(event) => { selectPreset(event.target.value); }}
        >
          {TYPE_VIEWS.map((view) => (
            <option key={view.key} value={view.key}>
              {view.label}
            </option>
          ))}
        </Select>
      </label>

      <div className="theme-kits">
        <div className="kit-row" role="group" aria-label="Icon kit">
          <span className="kit-name">Icons</span>
          <div className="kit-choices">
            {KIT_VIEWS.map((view) => (
              <Button
                key={view.key}
                variant="outline"
                size="sm"
                type="button"
                data-kit-choice={view.key}
                aria-pressed={config.iconKit === view.key}
                title={`${view.label} icon kit`}
                onClick={() => { selectIconKit(view.key); }}
              >
                <Icon name="cube" kit={view.key} className="choice-glyph" />
                {view.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="kit-row" role="group" aria-label="Corner style">
          <span className="kit-name">Corners</span>
          <div className="kit-choices">
            {RADIUS_VIEWS.map((view) => (
              <Button
                key={view.key}
                variant="outline"
                size="sm"
                type="button"
                data-radius={view.key}
                aria-pressed={config.radius === view.key}
                title={`${view.label} corners`}
                onClick={() => { selectRadius(view.key); }}
              >
                <span className="choice-radius" aria-hidden="true" style={{ borderRadius: view.sample }} />
                {view.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <Cluster gap="normal" className="lab-sliders">
        {CHROMA_VIEWS.map((view: BlockView) => (
          <Slider
            key={view.key}
            id={`lab-chroma-${view.key}`}
            label={`Chroma · ${view.label}`}
            value={chroma[view.key]}
            display={chroma[view.key].toFixed(2)}
            min={0}
            max={1}
            step={0.01}
            ariaText={`${chroma[view.key]} chroma`}
            onChange={(value) => { patchAxis('chroma', { [view.key]: value }); }}
          />
        ))}
      </Cluster>
      {/* The dial that was refused, and why. The store kept the brand the page
          paints; `null` on that leaf of the record hands it back to the pack. */}
      {refusal ? (
        <p className="lab-json-error" id="lab-refusal" role="status">
          {refusal}. The brand above is unchanged — clear that value with{' '}
          <code className="ds-inline-code">null</code> in the record to follow the pack.
        </p>
      ) : null}

      <Cluster gap="normal" className="lab-sliders">
        {STATE_VIEWS.map((view: BlockView) => (
          <Slider
            key={view.key}
            id={`lab-state-${view.key}`}
            label={`State · ${view.label}`}
            value={states[view.key]}
            display={states[view.key].toFixed(2)}
            min={0}
            max={1}
            step={0.01}
            ariaText={`${states[view.key]} opacity`}
            onChange={(value) => { patchAxis('states', { [view.key]: value }); }}
          />
        ))}
      </Cluster>

      <div className="token-tape" aria-hidden="true">
        <div className="tape-row">
          <span className="tape-name">Primary</span>
          <span className="tape" data-tape="primary">
            {theme.palettes.primary
              .filter((shade) => !shade.isCTA)
              .map((shade) => (
                <span key={shade.name} style={{ background: shade.hex }} />
              ))}
          </span>
        </div>
        <div className="tape-row">
          <span className="tape-name">Accent</span>
          <span className="tape" data-tape="accent">
            {theme.palettes.accent
              .filter((shade) => !shade.isCTA)
              .map((shade) => (
                <span key={shade.name} style={{ background: shade.hex }} />
              ))}
          </span>
        </div>
        <div className="tape-row">
          <span className="tape-name">Status</span>
          <span className="tape" data-tape="semantics">
            {roles.map((role) => (
              <span key={role} style={{ background: `var(--color-${role})` }} title={role} />
            ))}
          </span>
        </div>
      </div>

      <div className="lab-json">
        <label className="lab-json-name" htmlFor="lab-brand-json">
          Brand record
        </label>
        <textarea
          className="lab-json-field"
          id="lab-brand-json"
          spellCheck={false}
          rows={5}
          value={draft}
          placeholder="Export the current record, or paste one to move an axis this lab has no dial for."
          aria-describedby="lab-json-hint lab-brand-json-error"
          aria-invalid={jsonError ? true : undefined}
          onChange={(event) => { setDraft(event.target.value); }}
        />
        <div className="lab-json-actions">
          <Button variant="outline" size="sm" type="button" onClick={runExport} title="Write the current brand into the field">
            Export
          </Button>
          <Button variant="outline" size="sm" type="button" onClick={() => { void runCopy(); }} title="Copy the record to the clipboard">
            Copy
          </Button>
          <Button variant="outline" size="sm" type="button" onClick={runImport} title="Apply the record in the field">
            Import
          </Button>
        </div>
        <p className="lab-json-hint" id="lab-json-hint">
          The record is the same one the page stores: every axis, validated on read.
        </p>
        <p className="lab-json-error" id="lab-brand-json-error" role="alert" data-json-error={jsonError ? 'true' : undefined}>
          {jsonError}
        </p>
      </div>

      <div className="lab-actions">
        <Button variant="outline" size="sm" data-reset onClick={resetTheme} title="Restore the default pack, colour, typefaces, kit, scale, states, and corners">
          Reset
        </Button>
      </div>
    </div>
  );
}
