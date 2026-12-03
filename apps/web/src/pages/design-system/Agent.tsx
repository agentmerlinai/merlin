import { Table } from '@merlin/ui';
import llms from '@merlin/theme/llms.txt?raw';
import { MODEL } from '../../docs/model';
import { siteHref } from '../../data/site';
import { DsBlock } from './DsBlock';

/* The generated index is the one source for the agent-facing facts. The page
   parses it instead of repeating it, so a constraint cannot say one thing here
   and another in `llms.txt`. */
function section(heading: string) {
  const start = llms.indexOf(`## ${heading}`);
  if (start === -1) return '';
  const end = llms.indexOf('\n## ', start + 1);
  return llms.slice(start, end === -1 ? undefined : end);
}

const sentence = (text: string) => text.replace(/\s+/g, ' ').trim();

/* Markdown inline code becomes the page's code span. The text keeps one source;
   only the rendering changes. */
const inline = (text: string) =>
  text.split('`').map((part, index) =>
    index % 2 === 1 ? <code className="ds-inline-code" key={index}>{part}</code> : part,
  );

const CONSTRAINTS = [...section('Hard constraints').matchAll(/(?:^|\n)\d+\.\s+([\s\S]*?)(?=\n\d+\.|$)/g)]
  .map(([, body]) => sentence(body));

const LLMS_COMMANDS = Object.fromEntries(
  [...section('Commands').matchAll(/^- `([^`]+)` .*?— (.+)$/gm)].map(([, command, what]) => [command, sentence(what)]),
);

/* Two commands postdate the generated index. Their descriptions are local and
   the render test checks that every command names a real root script. */
const EXTRA_COMMANDS: Record<string, string> = {
  'npm run test:all': 'Every gate: unit, render, dev, pages, hero, Safari motion, and deck.',
  'npm run preview': 'Serve the built site for a visual check with agent-browser.',
};

const COMMANDS = ['npm run generate', 'npm run build', 'npm run test:pages', 'npm run test:all', 'npm run preview']
  .map((command) => [command, LLMS_COMMANDS[command] ?? EXTRA_COMMANDS[command]]);

const READS = MODEL.system.readOrder;

const STANCE = MODEL.system.stance;

export function Agent() {
  return (
    <div className="ds-story">
      <DsBlock id="agent-workflow" title="Agent workflow">
        <p className="ds-note">
          Read three artifacts in order. Then edit the file that owns the value
          and regenerate.
        </p>
        <ol className="ds-chain" aria-label="Agent read order">
          {READS.map((read) => (
            <li key={read.path}>
              <code>{read.path}</code>
              <span>{read.why}</span>
            </li>
          ))}
        </ol>
        <p className="ds-note">
          Change the value in <code className="ds-inline-code">packages/theme/tokens.js</code>,
          then run <code className="ds-inline-code">npm run generate</code>. A
          diff in a generated file means the edit landed in the wrong place. The
          skill at <code className="ds-inline-code">.agents/skills/merlin-design-system/</code> routes
          the same workflow.
        </p>
        <p className="ds-note">
          The authored system prose is checked too: every path, command, token,
          and symbol named in it resolves against the tree, or the build fails.
          Every other guard, from pack validation to style-output rules, is in the
          {' '}<a href={`${siteHref('/design-system/reference/rules/')}#guards`}>reference</a>.
        </p>
      </DsBlock>

      <DsBlock id="agent-guards" title="Agent guards">
        <p className="ds-note">
          {CONSTRAINTS.length} constraints bind every edit. Each one stops a
          second source of a value.
        </p>
        <ol className="ds-guards" aria-label="Hard constraints">
          {CONSTRAINTS.map((constraint, index) => (
            <li className="ds-guard" key={constraint}>
              <span className="ds-guard-n" aria-hidden="true">{index + 1}</span>
              <span>{inline(constraint)}</span>
            </li>
          ))}
        </ol>
        <div className="ds-limits">
          {STANCE.map((item) => (
            <p className="ds-limit" key={item.lead}>
              <strong>{item.lead}</strong>
              {item.body}
            </p>
          ))}
        </div>
      </DsBlock>

      <DsBlock id="commands" title="Commands">
        <Table
          label="Commands"
          size="sm"
          columns={['Command', 'What it does']}
          rows={COMMANDS.map(([command, what]) => [
            <code className="ds-inline-code">{command}</code>,
            inline(what),
          ])}
        />
        <p className="ds-note">
          The <a href={`${siteHref('/design-system/reference/operating/')}#workflow`}>verification ladder</a> names the order.
        </p>
      </DsBlock>
    </div>
  );
}
