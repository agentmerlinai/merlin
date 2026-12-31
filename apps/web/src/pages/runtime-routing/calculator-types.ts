import type { ProviderProfile } from '../../data/batch-catalog.ts';
import type { WireEvalSettings } from '../../data/wire-eval.ts';
import type { WireCalculatorInputs } from './wire-gap-calculator-model.ts';

export type Patch = (patch: Partial<WireCalculatorInputs>) => void;
export type SettingsPatch = (patch: Partial<WireEvalSettings>) => void;

export type CalculatorState = {
  inputs: WireCalculatorInputs;
  profile: ProviderProfile;
  patch: Patch;
  patchSettings: SettingsPatch;
};

export type Slice = Pick<CalculatorState, 'inputs' | 'profile' | 'patch' | 'patchSettings'>;
