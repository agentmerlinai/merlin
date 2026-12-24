import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { repo } from '../../data/project.ts';
import { paragraph } from '../../surfaces/inline.ts';

/* The homepage is a proof, not a feature list. The hero art shows the visual
   language; the use-case triptych shows the three outputs, the diagram section
   proves one compiled specification serves every surface, and the live section
   shows how an idea becomes a working experience. */

const header = (
  id: string,
  level: 1 | 2 | 3,
  copy: { eyebrow?: string; title: string; lead?: string },
): NestedElement => ({
  id,
  type: 'Header',
  props: { level, ...copy },
  children: [],
});

const section = (
  id: string,
  copy: { eyebrow?: string; title: string; lead?: string },
  body: NestedElement[],
): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children: body,
  slots: { header: [header(`${id}-header`, 2, copy)] },
});

export const home = defineNestedSurface({
  id: 'home',
  primaryAction: '/docs/',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'Hero',
        props: { id: 'top', emphasis: 'visual' },
        children: [],
        slots: {
          copy: [
            {
              id: 'top-copy',
              type: 'Stack',
              props: {},
              children: [
                header('top-header', 1, {
                  eyebrow: 'A design system built for agents',
                  title: 'Make something worth showing.',
                  lead: 'Build docs sites, presentations, and UI prototypes with your agents. Merlin gives them a design system they can use, shape, and extend—so what you make is yours, from the first page to the system behind it.',
                }),
                {
                  id: 'top-actions',
                  type: 'CTAGroup',
                  props: {
                    primary: { label: 'Start with the docs', href: '/docs/' },
                    secondary: { label: 'Star on GitHub', href: repo.star, icon: 'github' },
                  },
                  children: [],
                },
              ],
            },
          ],
          visual: [{ id: 'top-source', type: 'Mount', props: { island: 'mark-orbit' }, children: [] }],
        },
      },
      section(
        'usecases',
        {
          eyebrow: '01 · What you can make',
          title: 'One direction. Many ways to show it.',
          lead: 'Go from an idea to something people can read, view, or try. Your agent builds with a design system you can shape and grow together.',
        },
        [
          { id: 'usecases-showcase', type: 'Mount', props: { island: 'use-cases' }, children: [] },
        ],
      ),
      section(
        'diagrams',
        {
          eyebrow: '02 · Diagrams',
          title: 'Draw the system once. Show it everywhere.',
          lead: 'One typed spec compiles to fully static diagrams: the build validates it, the ELK engine lays out every reading, and the kit repaints them to fit any screen size and aspect ratio.',
        },
        [
          {
            id: 'diagram-figure',
            type: 'Wide',
            props: {},
            children: [
              { id: 'diagram-canvas', type: 'Diagram', props: { id: 'home-diagrams' }, children: [] },
            ],
          },
          {
            id: 'diagram-capabilities',
            type: 'FeatureGroup',
            props: {
              label: 'Diagram capabilities',
              columns: 4,
              presentation: 'ruled',
              items: [
                { title: 'Laid out by ELK.', icon: 'git-fork', body: 'The build hands the spec to the ELK engine once, resolving nodes, edges, and bands into coordinates before the page loads.' },
                { title: 'Fully static at build time.', icon: 'hard-drive', body: 'After validation against the closed contract, every drawing compiles to a committed geometry module. Pages load bytes, not a layout engine—no runtime, no shift.' },
                { title: 'Native to the design system.', icon: 'paint-brush', body: 'Nodes are real kit components, not an embedded SVG. Type, contrast, spacing, and role colour follow the active pack across docs pages, slides, and brands.' },
                { title: 'Reflows across screens.', icon: 'monitor', body: 'One spec pre-compiles readings for width and orientation; container queries pick the fit, stacking a wide flow on narrow or portrait screens instead of shrinking it.' },
              ],
            },
            children: [],
          },
          {
            id: 'diagram-actions',
            type: 'CTAGroup',
            props: {
              primary: { label: 'Explore the diagram compiler', href: '/diagrams/' },
              secondary: { label: 'Open the Diagram component', href: '/design-system/components/diagram/' },
              align: 'end',
            },
            children: [],
          },
        ],
      ),
      section(
        'live',
        {
          eyebrow: '03 · From idea to experience',
          title: 'Skip the handoff. Experience the idea.',
          lead: 'Work with your agent to build the site, presentation, or prototype itself—then explore it, give feedback, and refine it together.',
        },
        [
          {
            id: 'live-story',
            type: 'Wide',
            props: {},
            children: [
              { id: 'live-story-island', type: 'Mount', props: { island: 'live-story' }, children: [] },
            ],
          },
          {
            id: 'live-prose',
            type: 'Prose',
            props: {
              blocks: [
                paragraph('Instead of handing off Markdown, build a documentation site with diagrams and examples. Instead of a PowerPoint deck with fixed slides that can be hard to read on a phone, build a presentation that adapts to its screen.'),
                paragraph('Instead of stopping at a static Figma mockup, build a UI prototype that lets people try an interaction. These intermediate formats can still help your process; Merlin gives you another way to work from the start.'),
                paragraph('The build checks the code; your team decides what works for the audience and what is ready to share or ship.'),
              ],
            },
            children: [],
          },
        ],
      ),
    ],
  },
});

export default home;
