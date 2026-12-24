import { Fragment, type HTMLAttributes, type ReactNode } from 'react';
import { Surface } from '../Surface/Surface';
import styles from './Table.module.css';

/* One table renderer for the whole site. The first column is the row's
   identity, so it becomes a row header. Every cell carries its column name on
   `data-label`; the narrow layout paints that name above the value, so the
   stacked card never loses the column meaning.

   `surface`: `well` (default) puts the table on its own surface. `none` keeps
   the rhythm and lets a parent own the boundary — the case inside a
   `Disclosure`, where a second well would nest two recessions.

   `expand`: one full-width strip under the row, with the control as the
   strip's first line. The kit owns the control, so the page cannot place it in
   a distant cell: the summary and the content share one left edge and one
   reading position, which is the only geometry a disclosure can claim. The
   strip belongs to the row, not to a column, so the table never invents a
   seventh column. A table is a grid: the evidence must stay a row, so the strip
   is a row, not a block disclosure nested in a cell.

   The disclosure is native: the platform owns `open`, the keyboard, and the
   focus. No script can leave a dead control, so the table ships no controller
   and no no-JS override. `defaultOpen` is an authored starting pose; the
   default is closed. */
export type TableColumn = string | { label: string; align?: 'start' | 'end' };

export type TableRowProps = HTMLAttributes<HTMLTableRowElement> &
  Record<`data-${string}`, string | number | undefined>;

/* `label` names the evidence and its count; `content` is the evidence. The
   panel's id names the content for deep links. `defaultOpen` is an initial pose
   for a static preview, never a second owner of the state; the default is
   closed. */
export type TableExpand = {
  id: string;
  label: ReactNode;
  content: ReactNode;
  defaultOpen?: boolean;
};

export type TableRow =
  | ReactNode[]
  | { cells: ReactNode[]; props?: TableRowProps; expand?: TableExpand };

const SIZES = { md: styles['md'], sm: styles['sm'] };

/* `none` declares that the parent owns the perimeter, so the table paints no
   surface of its own. Used inside a Disclosure. */
export type TableSurface = 'well' | 'none';

export type TableProps = {
  label: string;
  columns: TableColumn[];
  rows: TableRow[];
  size?: keyof typeof SIZES;
  surface?: TableSurface;
  className?: string;
  /* Page-sheet anchor; painted as `data-surface-el` on the root. */
  hook?: string;
};

const labelOf = (column: TableColumn) => (typeof column === 'string' ? column : column.label);
const alignOf = (column: TableColumn) => (typeof column === 'string' ? undefined : column.align);
const rowOf = (row: TableRow): { cells: ReactNode[]; props?: TableRowProps; expand?: TableExpand } =>
  Array.isArray(row) ? { cells: row } : row;

export function Table({ label, columns, rows, size = 'md', surface = 'well', className, hook }: TableProps) {
  const rootClass = [surface === 'none' ? styles['flush'] : undefined, styles['root'], SIZES[size], className]
    .filter(Boolean)
    .join(' ');
  const labels = columns.map(labelOf);

  return (
    <Surface surface={surface} className={rootClass} data-component="Table" data-surface-el={hook}>
      <table aria-label={label}>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th scope="col" data-align={alignOf(column)} data-type-part="head" key={index}>
                {labels[index]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => {
            const { cells, props, expand } = rowOf(row);
            if (cells.length !== columns.length) {
              throw new Error(
                `Table "${label}": row ${rowIndex + 1} has ${cells.length} cells, expected ${columns.length}`
              );
            }
            return (
              <Fragment key={rowIndex}>
                <tr {...props}>
                  {cells.map((cell, cellIndex) =>
                    cellIndex === 0 ? (
                      <th scope="row" data-label={labels[cellIndex]} data-type-part="rowhead" key={cellIndex}>
                        {cell}
                      </th>
                    ) : (
                      <td
                        data-label={labels[cellIndex]}
                        data-align={alignOf(columns[cellIndex] ?? '')}
                        data-type-part="cell"
                        key={cellIndex}
                      >
                        {cell}
                      </td>
                    )
                  )}
                </tr>
                {expand ? (
                  <tr className={styles['expand']}>
                    <td colSpan={columns.length}>
                      <details className={styles['detail']} open={expand.defaultOpen || undefined}>
                        <summary className={styles['summary']}>
                          <span data-type-part="summary">{expand.label}</span>
                          <span className={styles['mark']} aria-hidden="true" />
                        </summary>
                        <div className={styles['panel']} id={expand.id}>{expand.content}</div>
                      </details>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </Surface>
  );
}
