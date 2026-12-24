/* Code-block behavior is progressive: the server renders the complete source,
   and this controller adds clipboard confirmation and the wrap toggle. */

const BLOCK = '[data-code-block]';
const RESET_MS = 1600;
const WIRED = new WeakSet<HTMLElement>();
const TIMERS = new WeakMap<HTMLButtonElement, number>();

function sourceOf(code: HTMLElement): string {
  const lines = [...code.querySelectorAll<HTMLElement>('[data-code-line]')];
  if (lines.length === 0) return code.textContent;
  return lines.map((line) => line.querySelector<HTMLElement>(':scope > span')?.textContent ?? '').join('\n');
}

function say(status: HTMLElement | null, message: string): void {
  if (status) status.textContent = message;
}

function confirm(button: HTMLButtonElement, status: HTMLElement | null, label: string): void {
  clearTimeout(TIMERS.get(button));
  button.textContent = 'Copied';
  say(status, 'Code copied');
  TIMERS.set(button, window.setTimeout(() => { button.textContent = label; }, RESET_MS));
}

async function copy(block: HTMLElement, button: HTMLButtonElement, label: string): Promise<void> {
  const code = block.querySelector<HTMLElement>('[data-code-source]');
  if (!code) return;
  const status = block.querySelector<HTMLElement>('[data-code-status]');
  try {
    await navigator.clipboard.writeText(sourceOf(code));
    confirm(button, status, label);
  } catch {
    say(status, 'Copy failed');
  }
}

function wire(block: HTMLElement): void {
  if (WIRED.has(block)) return;
  WIRED.add(block);
  const copyButton = block.querySelector<HTMLButtonElement>('[data-code-action="copy"]');
  const wrapButton = block.querySelector<HTMLButtonElement>('[data-code-action="wrap"]');
  if (copyButton) {
    const label = copyButton.textContent;
    copyButton.addEventListener('click', () => { void copy(block, copyButton, label); });
  }
  wrapButton?.addEventListener('click', () => {
    const next = block.dataset.wrap !== 'true';
    block.dataset.wrap = next ? 'true' : 'false';
    wrapButton.setAttribute('aria-pressed', String(next));
  });
}

export function initCodeBlocks(): void {
  for (const block of document.querySelectorAll<HTMLElement>(BLOCK)) wire(block);
}
