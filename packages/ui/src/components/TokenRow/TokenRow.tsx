import styles from './TokenRow.module.css';

/* A token row is the one place a page shows theme values as a compact rail.
   The shape reads the named token; the label names the role. The row cannot
   carry a raw colour because every swatch is `var(--token)`. */
export type TokenItem = {
  token: string;
  label: string;
};

export type TokenRowProps = {
  label: string;
  items: readonly TokenItem[];
  className?: string;
};

const TOKEN = /^--[a-z0-9][a-z0-9-]*$/;

export function TokenRow({ label, items, className }: TokenRowProps) {
  return (
    <div className={[styles['root'], className].filter(Boolean).join(' ')} data-component="TokenRow" role="group" aria-label={label}>
      {items.map((item) => {
        if (!TOKEN.test(item.token)) throw new Error(`TokenRow: "${item.token}" is not a token name`);
        return (
          <span className={styles['item']} key={item.token}>
            <span className={styles['swatch']} style={{ background: `var(${item.token})` }} aria-hidden="true" />
            <span className={styles['label']} data-type-part="label">{item.label}</span>
            <code className={styles['token']} data-type-part="token">{item.token}</code>
          </span>
        );
      })}
    </div>
  );
}
