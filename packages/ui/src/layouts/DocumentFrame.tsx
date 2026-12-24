import type { ReactNode } from 'react';

/* The document frame is the only owner of the tree/content/rail split. The
   slots are page data; the frame owns spans, stack rung, and sticky behavior. */
export function DocumentFrame({
  aside,
  trail,
  children,
}: {
  aside: ReactNode;
  trail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="wrap grid document-frame grid--stack-xxl"
      data-layout="DocumentFrame"
      data-spacing="gap"
    >
      <aside className="document-frame__aside sticky-above-xxl" data-layout-span="document-aside" data-role="chrome" data-slot="aside">{aside}</aside>
      <div
        className="document-frame__main" data-layout-span="document-main"
        data-layout="DocumentFrame"
        data-role="flow"
        data-slot="main"
        data-spacing="gap"
      >
        {trail ? <div className="document-frame__trail" data-slot="trail" data-role="flow">{trail}</div> : null}
        <div className="document-frame__flow" data-spacing="gap">
          {children}
        </div>
      </div>
    </div>
  );
}
