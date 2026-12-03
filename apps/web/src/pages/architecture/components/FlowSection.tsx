import type { ReactNode } from 'react';
import { Icon } from '../../../components/Icon';

/* Every section of the document shares one frame: a sticky rail for the
   reader's position, then the content column. Six sections repeat the frame,
   so it lives here and the section files own only their subject. */
export function FlowSection({
  id,
  index,
  eyebrow,
  title,
  icon,
  children,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
  icon: string;
  children: ReactNode;
}) {
  return (
    <section className="section section--flow" id={id}>
      <div className="wrap arch-grid">
        <div className="arch-rail">
          <p className="eyebrow">
            <Icon name={icon} className="icon" />
            {eyebrow}
          </p>
          <p className="arch-rail-index">{index}</p>
        </div>
        <div className="arch-body">
          <h2>{title}</h2>
          {children}
        </div>
      </div>
    </section>
  );
}
