/* The proposal's chapters. The hero contents list, the page rail, and the
   search index derive from this one array; the chapter components own the
   bodies. Roadmap and delivery live on their own route. */
export const ARCHITECTURE_CHAPTERS = [
  { id: 'why', index: '01', label: 'The boundary', icon: 'shield-check' },
  { id: 'architecture', index: '02', label: 'Three layers', icon: 'cube' },
  { id: 'flow', index: '03', label: 'One path', icon: 'git-branch' },
  { id: 'considerations', index: '04', label: 'Considerations', icon: 'puzzle-piece' },
];

/* The delivery route repeats the numbering, so the two pages read as one
   document split at a task boundary. */
export const ROADMAP_SECTIONS = [
  { id: 'roadmap', index: '05', label: 'Roadmap' },
  { id: 'agreement', index: '06', label: 'How a PR lands' },
];
