export type ReferenceSection = { id: string; label: string };

export type ReferenceDomain = {
  id: string;
  label: string;
  lead: string;
  href: string;
  sections: ReferenceSection[];
};

export declare const REFERENCE_BASE: string;
export declare const REFERENCE_DOMAINS: ReferenceDomain[];
