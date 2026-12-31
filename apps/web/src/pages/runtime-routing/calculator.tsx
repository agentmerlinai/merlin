import { useMemo, useState } from 'react';
import { ConversationFields } from './calculator-controls.tsx';
import { AdvancedFields, WaitFields } from './calculator-advanced.tsx';
import { CatalogDetails } from './calculator-catalog.tsx';
import { CalculatorSummary, OutputBreakdown } from './calculator-output.tsx';
import type { Patch, SettingsPatch } from './calculator-types.ts';
import {
  DEFAULT_WIRE_CALCULATOR_INPUTS, inputsWithConversation, runWireCalculator, type WireCalculatorInputs,
} from './wire-gap-calculator-model.ts';

const cloneDefaults = (): WireCalculatorInputs => ({
  ...DEFAULT_WIRE_CALCULATOR_INPUTS,
  settings: {
    ...DEFAULT_WIRE_CALCULATOR_INPUTS.settings,
    tierWaitSeconds: { ...DEFAULT_WIRE_CALCULATOR_INPUTS.settings.tierWaitSeconds },
  },
});

/* The wire-gap calculator replays recorded example conversations through the
   shared simulator. State starts at the defaults, so server render and hydrated
   island paint the same first frame. */
export function CostModelCalculator() {
  const [inputs, setInputs] = useState<WireCalculatorInputs>(cloneDefaults);
  const [selectedTurn, setSelectedTurn] = useState(0);
  const out = useMemo(() => runWireCalculator(inputs), [inputs]);
  const profile = out.profile;
  const patch: Patch = (next) => {
    if (next.conversationId !== undefined) setSelectedTurn(0);
    /* A conversation change also aligns the profile to its slice default;
       an explicit profileId in the same patch still wins. */
    setInputs((prev) => ({
      ...(next.conversationId !== undefined ? inputsWithConversation(prev, next.conversationId) : prev),
      ...next,
    }));
  };
  const patchSettings: SettingsPatch = (next) => {
    setInputs((prev) => ({ ...prev, settings: { ...prev.settings, ...next } }));
  };
  const reset = () => {
    setSelectedTurn(0);
    setInputs(cloneDefaults());
  };
  const lastTurn = Math.max(0, out.result.rows.length - 1);
  const selected = Math.min(selectedTurn, lastTurn);
  return (
    <div className="batch-calc">
      <CalculatorSummary out={out} onReset={reset} />
      <div className="batch-calc-groups">
        <ConversationFields profile={profile} inputs={inputs} patch={patch} patchSettings={patchSettings} />
        <WaitFields profile={profile} inputs={inputs} patch={patch} patchSettings={patchSettings} />
      </div>
      {/* One descriptive expert door: every non-primary knob sinks here, grouped by question. */}
      <details id="batch-calc-section-tune" className="batch-calc-details">
        <summary className="batch-calc-summary">
          Advanced assumptions: pricing date, penalties, token scales &amp; cache shape
        </summary>
        <div className="batch-calc-groups">
          <AdvancedFields profile={profile} inputs={inputs} patch={patch} patchSettings={patchSettings} />
        </div>
      </details>
      <OutputBreakdown out={out} selectedTurn={selected} onSelectTurn={setSelectedTurn} />
      <CatalogDetails profile={profile} />
    </div>
  );
}
