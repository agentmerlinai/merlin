import type { IllustrationSpec } from '@merlin/ui';

export const LIVE_STORY: IllustrationSpec = {
  id: 'live-story',
  layout: 'story',
  alt: 'Your agent builds a working experience directly, bypassing the Markdown, PowerPoint, or Figma mockup handoff.',
  caption: 'Skip the handoff and review the experience itself. The build checks the code behind it.',
  figures: [
    {
      id: 'agent',
      figure: 'support',
      title: 'Your agent',
      meta: 'Works with your design system',
      icon: 'robot',
      tone: 'accent',
    },
    {
      id: 'handoff',
      figure: 'draft',
      title: 'The handoff',
      meta: 'Markdown · PowerPoint · Figma mockup',
      icon: 'frame-corners',
      state: 'retired',
      tone: 'contrast',
    },
    {
      id: 'experience',
      figure: 'page',
      title: 'A working experience',
      meta: 'Real components, content, and layout',
      icon: 'check-circle',
      tone: 'primary',
    },
  ],
  links: [
    { from: 'agent', to: 'handoff', kind: 'wave', tone: 'ink', state: 'retired' },
    { from: 'handoff', to: 'experience', kind: 'path', tone: 'ink', state: 'retired' },
    { from: 'agent', to: 'experience', kind: 'bypass', tone: 'accent', label: 'Builds directly' },
  ],
};
