/* One TypeScript program per build. The checker resolves imported and
   inherited types, which a source-file scan cannot see. The ui tsconfig is the
   compiler contract; this module never restates it. */

import path from 'node:path';
import ts from 'typescript';

export const diagnosticText = (diagnostic: ts.Diagnostic): string =>
  ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');

export function createProgram(root: string): { program: ts.Program; checker: ts.TypeChecker } {
  const configPath = path.join(root, 'packages/ui/tsconfig.json');
  const config = ts.readConfigFile(configPath, (file) => ts.sys.readFile(file));
  if (config.error) throw new Error(`analysis: ${diagnosticText(config.error)}`);
  const raw: unknown = config.config;
  const parsed = ts.parseJsonConfigFileContent(raw, ts.sys, path.dirname(configPath));
  const program = ts.createProgram(parsed.fileNames, { ...parsed.options, noEmit: true });
  return { program, checker: program.getTypeChecker() };
}
