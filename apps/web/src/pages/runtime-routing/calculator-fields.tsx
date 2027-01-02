import { Fragment, type ReactNode } from 'react';
import { Button, Select, Slider } from '@merlin/ui';

export type ChoiceOption = { id: string; label: ReactNode };

type SliderFieldProps = {
  idKey: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
  ariaText: string;
  onChange: (value: number) => void;
};

export function SliderField({ idKey, ...props }: SliderFieldProps) {
  return <Slider id={`batch-calc-${idKey}`} {...props} />;
}

export function ChoiceRow({ label, options, value, onSelect }: {
  label: string;
  options: readonly ChoiceOption[];
  value: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="batch-calc-fixed">{label}</span>
      <div className="batch-calc-presets">
        {options.map((option) => (
          <Button key={option.id} type="button" size="sm" variant="outline"
            aria-pressed={value === option.id} onClick={() => { onSelect(option.id); }}>
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function SelectField({ id, label, value, onChange, children }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <Select id={id} label={label} value={value}
      onChange={(event) => { onChange(event.target.value); }}>
      {children}
    </Select>
  );
}

export function Stat({ label, value, className = 'batch-calc-stat', ...rest }: {
  label: string; value: ReactNode; className?: string;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={className} {...rest}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/* Long endpoints and source URLs wrap at punctuation without a second CSS rule. */
export function Wrappable({ text }: { text: string }) {
  const parts = text.split(/(?<=[/?&=·:,._-])/u);
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>{part}{index < parts.length - 1 ? <wbr /> : null}</Fragment>
      ))}
    </>
  );
}
