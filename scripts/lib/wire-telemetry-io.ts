import { createReadStream, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { WireTurnEvent } from '../../apps/web/src/data/wire-gap-learn.ts';
import { wireDurationMs } from '../../apps/web/src/data/wire-router.ts';

export const sessionInTrain = (session: string): boolean => {
  let h = 0;
  for (const ch of session) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % 10 < 8;
};

export const collectNdjsonFiles = (input: string): string[] => {
  const stat = statSync(input);
  if (stat.isFile()) return [input];
  if (!stat.isDirectory()) throw new Error(`input is neither a file nor a directory: ${input}`);
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === 'turns.ndjson') found.push(full);
    }
  };
  walk(input);
  return found.sort();
};

export type WireSourceSummary = { id: string; label: string; turns: number; sessions: number };

type NumberedLine = { text: string; lineNumber: number };

const lineStream = async function* (file: string): AsyncGenerator<NumberedLine> {
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of rl) {
      lineNumber += 1;
      if (line.trim()) yield { text: line, lineNumber };
    }
  } finally {
    rl.close();
  }
};

const parseJsonLine = (text: string, file: string, lineNumber: number): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${file}:${lineNumber}: invalid JSON: ${detail}`, { cause: error });
  }
};

type CanonicalEvent = WireTurnEvent & { harness: string };
const canonicalEvent = (row: unknown, file: string, lineNumber: number): CanonicalEvent => {
  if (typeof row !== 'object' || row === null) throw new Error(`${file}:${lineNumber}: canonical turn must be an object`);
  const t = row as Record<string, unknown>;
  const sessionId = typeof t.session === 'string' ? t.session : '';
  const { startMs: arrivalMs, endMs: responseEndMs } = t;
  if (!sessionId) throw new Error(`${file}:${lineNumber}: canonical turn has an empty session`);
  if (typeof arrivalMs !== 'number' || typeof responseEndMs !== 'number') {
    throw new Error(`${file}:${lineNumber}: canonical turn requires numeric startMs and endMs`);
  }
  wireDurationMs(arrivalMs, responseEndMs);
  const lineage = t.lineageId ?? sessionId;
  if (typeof lineage !== 'string') throw new Error(`${file}:${lineNumber}: invalid lineageId`);
  return {
    sessionId, harness: typeof t.harness === 'string' ? t.harness : '',
    lineageId: lineage || sessionId,
    arrivalMs,
    responseEndMs,
    trigger: t.stepTrigger === 'user' ? 'user' : 'tool',
  };
};

export const canonicalEventsFromFiles = async function* (
  files: readonly string[],
): AsyncGenerator<CanonicalEvent> {
  for (const file of files) {
    for await (const line of lineStream(file)) {
      yield canonicalEvent(parseJsonLine(line.text, file, line.lineNumber), file, line.lineNumber);
    }
  }
};

export const jsonlEventsFromFile = async function* (
  file: string,
  mapLine: (row: unknown) => WireTurnEvent | null,
): AsyncGenerator<WireTurnEvent> {
  for await (const line of lineStream(file)) {
    const event = mapLine(parseJsonLine(line.text, file, line.lineNumber));
    if (event !== null) yield event;
  }
};
