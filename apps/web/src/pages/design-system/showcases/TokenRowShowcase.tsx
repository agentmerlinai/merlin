import { TokenRow } from '@merlin/ui';

export const tokenRowShowcase = {
  id: 'token-row',
  title: 'Token row',
  description: 'A compact rail of theme values. Each swatch reads the token it names.',
  render: () => (
    <TokenRow
      label="Core tokens"
      items={[
        { token: '--color-primary', label: 'Primary' },
        { token: '--color-accent', label: 'Accent' },
        { token: '--surface-2', label: 'Surface' },
        { token: '--border-default', label: 'Border' },
      ]}
    />
  ),
};
