#!/usr/bin/env node
/**
 * Fails on type errors that mean broken code: syntax errors, unresolved imports, undefined or
 * duplicate names, and calls with the wrong number of arguments. The codebase is mostly untyped
 * JavaScript, so inference noise such as TS2339 stays out of CODES.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODES = new Set([
  2300, 2451, // duplicate name
  2304, 2552, 2662, 2663, 18004, // undefined name
  2305, 2307, 2459, 2460, 2613, 2614, 2724, 5097, // import or export that does not exist
  2349, 2351, 2554, 2555, // not callable, or wrong argument count
  2448, 2454, 2588, // used before assignment, or assignment to a constant
]);

export function isBreaking(code) {
  return (code >= 1000 && code < 2000) || CODES.has(code);
}

export function findTypeErrors(repoRoot) {
  const configPath = path.join(repoRoot, 'tsconfig.json');
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  const { options, fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, repoRoot);
  const program = ts.createProgram(fileNames, options);
  return ts.getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.file && isBreaking(diagnostic.code))
    .map(({ file, start, code, messageText }) => {
      const { line, character } = file.getLineAndCharacterOfPosition(start);
      const name = path.relative(repoRoot, file.fileName).replaceAll('\\', '/');
      return `[LINT_TYPE_ERROR] ${name}:${line + 1}:${character + 1}: TS${code}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`;
    });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const errors = findTypeErrors(REPO_ROOT);
  for (const error of errors) console.error(error);
  if (errors.length) {
    console.error(`\n${errors.length} type errors. Fix the code; do not add a suppression comment.`);
    process.exit(1);
  }
  console.log('PASS: No breaking type errors.');
}
