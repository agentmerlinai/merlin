import type { Theme } from './tokens';

export type DtcgType = 'color' | 'dimension' | 'number' | 'fontFamily' | 'string';
export type DtcgToken = { $type: DtcgType; $value: string };
export type DtcgDocument = Record<string, DtcgToken | Record<string, DtcgToken>>;

export function inferType(value: unknown): DtcgType;
export function toDtcg(
  theme: Pick<Theme, 'primitives' | 'semanticLight'>,
  overrides?: Record<string, string>
): DtcgDocument;
export function fromDtcg(document: Record<string, unknown>): Record<string, string>;
