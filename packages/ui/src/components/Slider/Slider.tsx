import { useEffect, useId, useRef } from 'react';
import styles from './Slider.module.css';

export type SliderProps = {
  id?: string;
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  ariaText?: string;
  /* A brand swatch for a hue dial; the lab's two colour knobs use it. */
  swatch?: 'primary' | 'accent';
  onChange: (value: number) => void;
  disabled?: boolean;
} & React.RefAttributes<HTMLInputElement>;

export function Slider({ id, label, value, display, min, max, step, ariaText, swatch, onChange, disabled, ref }: SliderProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const range = useRef<HTMLInputElement>(null);

  /* The store may refuse a move, so the DOM node can diverge from the model.
     Every paint hands the thumb back the accepted value. */
  useEffect(() => {
    const node = range.current;
    if (node && Number(node.value) !== value) node.value = String(value);
  });

  /* Custom track paint fills to the accepted value; a degenerate range fills nothing. */
  const fill = max <= min ? 0 : ((value - min) / (max - min)) * 100;

  return (
    <div className={styles['root']} data-component="Slider">
      <div className={styles['head']}>
        {swatch ? <span className={styles['swatch']} data-variant={swatch} aria-hidden="true" /> : null}
        <label className={styles['label']} htmlFor={inputId} data-type-part="label">{label}</label>
        <output className={styles['value']} id={`${inputId}-value`} htmlFor={inputId} data-type-part="value">{display}</output>
      </div>
      <input
        ref={(node) => {
          range.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        className={styles['range']}
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--slider-fill': `${fill}%` } as React.CSSProperties}
        aria-valuetext={ariaText ?? display}
        disabled={disabled}
        onChange={(event) => { onChange(Number(event.target.value)); }}
      />
    </div>
  );
}
