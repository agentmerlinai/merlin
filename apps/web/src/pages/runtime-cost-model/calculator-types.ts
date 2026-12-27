import type { ProviderProfile } from '../../data/batch-catalog.ts';
import type {
  EstimationInputs,
  WorkloadAggregates,
  WorkloadSelection,
} from '../../data/batch-estimation.ts';

export type Patch = (patch: Partial<EstimationInputs>) => void;
export type AggregatePatch = (patch: Partial<WorkloadAggregates>) => void;

export type CalculatorState = {
  selection: WorkloadSelection;
  aggregates: WorkloadAggregates;
  inputs: EstimationInputs;
  patch: Patch;
  aggregatePatch: AggregatePatch;
  profile: ProviderProfile;
};

export type WorkloadFieldsProps = Pick<
  CalculatorState, 'selection' | 'aggregates' | 'inputs' | 'patch' | 'aggregatePatch'
>;
