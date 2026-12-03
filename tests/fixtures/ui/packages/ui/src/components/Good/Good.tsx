export type GoodProps = {
  label: string;
  tone?: 'a' | 'b';
};

export function Good({ label, tone = 'a' }: GoodProps) {
  return <div data-tone={tone}>{label}</div>;
}
