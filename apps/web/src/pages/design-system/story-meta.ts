/* The story's acts. The page renders one section per entry, and the rail, the
   search index, and the route chunk all read this one list. Labels are the
   reader's words, not the anchor ids. */

export type StorySection = { id: string; label: string };

export const STORY_SECTIONS: StorySection[] = [
  { id: 'problem', label: 'The problem' },
  { id: 'principles', label: 'Principles' },
  { id: 'approach', label: 'How it works' },
  { id: 'kit', label: 'The kit' },
  { id: 'extend', label: 'Change it' },
  { id: 'next', label: 'Next' },
];
