import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import styles from './Tabs.module.css';

/* A tab strip names sibling views of one container. The strip may sit on any
   side; the side is logical, so an RTL document mirrors it. The panel is a slot:
   the caller owns the content and its semantics, the strip owns only the choice.
   The component paints no perimeter — the caller composes a `Surface` when the
   view should read as one object (`composition.boundary`). */

export type TabsSide = 'top' | 'right' | 'bottom' | 'left';

export type TabItem = {
  id: string;
  label: string;
  icon?: ReactNode;
};

export type TabsProps = {
  items: readonly TabItem[];
  /** The tablist's accessible name. */
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  side?: TabsSide;
  /** Base for the tab and panel ids. Pass it when the list is server-rendered
      inside an island, where a generated id can differ at hydration. */
  id?: string;
  className?: string;
  children: ReactNode;
};

const HORIZONTAL: ReadonlySet<TabsSide> = new Set(['top', 'bottom']);

const isRtl = (node: HTMLElement): boolean => getComputedStyle(node).direction === 'rtl';

/* One key map for the strip. The axis follows the declared side, and a
   horizontal strip reverses in RTL so the forward arrow stays the reader's
   forward. Home and End ignore the axis. */
function nextIndex(key: string, side: TabsSide, list: HTMLElement, current: number, count: number): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const horizontal = HORIZONTAL.has(side);
  const direction = key === 'ArrowDown' || key === 'ArrowRight' ? 1
    : key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 0;
  if (direction === 0) return null;
  /* The wrong axis belongs to the page, not to the strip. */
  if (horizontal !== (key === 'ArrowLeft' || key === 'ArrowRight')) return null;
  const step = horizontal && isRtl(list) ? -direction : direction;
  return (current + step + count) % count;
}

export function Tabs({
  items, label, value, defaultValue, onValueChange, side = 'top', id, className, children,
}: TabsProps) {
  const base = id ?? useId();
  const list = useRef<HTMLDivElement | null>(null);
  const [uncontrolled, setUncontrolled] = useState(defaultValue ?? items[0]?.id ?? '');
  const current = value ?? uncontrolled;
  const active = items.findIndex((item) => item.id === current);

  /* An empty strip or an unknown selection is a caller bug, not a render pose. */
  const shown = items[active];
  if (!shown) throw new Error(items.length === 0 ? 'Tabs: items must not be empty' : `Tabs: no tab "${current}"`);

  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = `${base}-panel`;

  const select = (id: string) => {
    if (value === undefined) setUncontrolled(id);
    onValueChange?.(id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextIndex(event.key, side, event.currentTarget, active, items.length);
    if (next === null) return;
    const target = items[next];
    if (!target) return;
    event.preventDefault();
    select(target.id);
    (event.currentTarget.children[next] as HTMLElement | undefined)?.focus();
  };

  return (
    <div id={id} className={[styles['root'], className].filter(Boolean).join(' ')} data-component="Tabs" data-side={side}>
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        aria-orientation={HORIZONTAL.has(side) ? 'horizontal' : 'vertical'}
        className={styles['list']}
        onKeyDown={onKeyDown}
      >
        {items.map((item) => {
          const selected = item.id === current;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={tabId(item.id)}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              className={styles['tab']}
              onClick={() => { select(item.id); }}
            >
              {item.icon ? <span className={styles['icon']} aria-hidden="true">{item.icon}</span> : null}
              <span className={styles['label']} data-type-part="label">{item.label}</span>
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(shown.id)}
        tabIndex={0}
        className={styles['panel']}
      >
        {children}
      </div>
    </div>
  );
}
