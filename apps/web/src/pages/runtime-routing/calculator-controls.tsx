import type { ProviderProfile } from '../../data/batch-catalog.ts';
import { MODELS_BY_PROVIDER, PROVIDERS } from './calculator-format.ts';
import { SelectField, SliderField } from './calculator-fields.tsx';
import type { CalculatorState, Patch } from './calculator-types.ts';
import { WIRE_CONVERSATIONS, type WireCalculatorConversation } from './wire-gap-calculator-model.ts';

function ConversationSelect({ inputs, patch }: { inputs: CalculatorState['inputs']; patch: Patch }) {
  return (
    <SelectField id="batch-calc-conversation" label="Example conversation" value={inputs.conversationId}
      onChange={(conversationId) => { patch({ conversationId }); }}>
      {WIRE_CONVERSATIONS.map((conversation: WireCalculatorConversation) => (
        <option key={conversation.id} value={conversation.id}>{conversation.label}</option>
      ))}
    </SelectField>
  );
}

function ProviderSelect({ profile, onChangeProfile }: {
  profile: ProviderProfile;
  onChangeProfile: (id: string) => void;
}) {
  return (
    <SelectField id="batch-calc-provider" label="Provider" value={profile.provider}
      onChange={(provider) => {
        const first = MODELS_BY_PROVIDER.get(provider)?.[0];
        if (first) onChangeProfile(first.id);
      }}>
      {PROVIDERS.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
    </SelectField>
  );
}

function ProfileSelect({ profile, onChangeProfile }: {
  profile: ProviderProfile;
  onChangeProfile: (id: string) => void;
}) {
  const models = MODELS_BY_PROVIDER.get(profile.provider) ?? [];
  return (
    <SelectField id="batch-calc-model" label="Model profile" value={profile.id} onChange={onChangeProfile}>
      {models.map((model) => <option key={model.id} value={model.id}>{model.model}</option>)}
    </SelectField>
  );
}

function DecisionSliders({ inputs, patch }: { inputs: CalculatorState['inputs']; patch: Patch }) {
  return (
    <>
      <SliderField idKey="kappa" label="Pool-switch penalty κ" min={0} max={1} step={0.05}
        value={inputs.kappa} display={inputs.kappa.toFixed(2)} ariaText={`${inputs.kappa.toFixed(2)} switch penalty`}
        onChange={(kappa) => { patch({ kappa }); }} />
      <SliderField idKey="margin" label="Extra switch margin (fraction of one Live-default turn cost)" min={0} max={0.2} step={0.005}
        value={inputs.margin} display={inputs.margin.toFixed(3)} ariaText={`${inputs.margin.toFixed(3)} margin`}
        onChange={(margin) => { patch({ margin }); }} />
    </>
  );
}

export function ConversationFields({ profile, inputs, patch }: CalculatorState) {
  const changeProfile = (profileId: string) => { patch({ profileId }); };
  return (
    <fieldset className="batch-calc-group">
      <legend>1 · Conversation &amp; model</legend>
      <ConversationSelect inputs={inputs} patch={patch} />
      <div className="batch-calc-pair">
        <ProviderSelect profile={profile} onChangeProfile={changeProfile} />
        <ProfileSelect profile={profile} onChangeProfile={changeProfile} />
      </div>
      <DecisionSliders inputs={inputs} patch={patch} />
    </fieldset>
  );
}
