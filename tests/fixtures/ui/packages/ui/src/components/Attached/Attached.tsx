export type AttachedProps = { label: string };

function AttachedRoot({ label }: AttachedProps) {
  return <div>{label}</div>;
}

function Part({ children }: { children: React.ReactNode }) {
  return <span>{children}</span>;
}

export const Attached = Object.assign(AttachedRoot, { Part });
