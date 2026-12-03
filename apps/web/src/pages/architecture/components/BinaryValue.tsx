import type { ReactNode } from 'react';
import { Icon } from '../../../components/Icon';

/* A binary fact is state, not prose: the glyph shows it and the accessible
   name states it. A qualifier stays visible because it changes the meaning
   ("at cache rates" is not the same billing rule as a plain yes). */
export function BinaryValue({ value, note }: { value: boolean; note?: string }) {
  const state = value ? 'On' : 'Off';
  return (
    <span
      className="arch-binary"
      role="img"
      aria-label={note ? `${state}, ${note}` : state}
      data-binary={value ? 'on' : 'off'}
    >
      <Icon name={value ? 'icon-check' : 'icon-x'} />
      {note ? <span className="arch-binary-note">{note}</span> : null}
    </span>
  );
}

/* The document writes toggles as words. Map only a whole cell that is a
   toggle so a sentence that happens to start with "No" stays prose. */
const TOGGLE = /^(Yes|No|On|Off)(?:,\s*(.+))?$/;

export function binaryCell(cell: string): ReactNode {
  const match = TOGGLE.exec(cell);
  if (!match) return cell;
  const [, state, note] = match;
  return <BinaryValue value={state === 'Yes' || state === 'On'} note={note} />;
}
