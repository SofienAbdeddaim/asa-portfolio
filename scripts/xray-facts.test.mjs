// The X-ray view (ADR 26) shows two figures about the code base. They are typed in
// apps/web/src/app/core/xray.ts, so this test keeps them honest: the ADR count must match
// docs/adr/, and the repository must hold at least the advertised number of test cases.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const TEST_DIRS = [
  'apps/web/src',
  'apps/api/src',
  'apps/api/test',
  'packages/shared/src',
  'e2e/tests',
  'scripts',
];
const SKIP = new Set(['node_modules', 'dist', '.angular']);

async function figures() {
  const source = await readFile(join(root, 'apps/web/src/app/core/xray.ts'), 'utf8');
  const match = source.match(/XRAY_FACTS = \{ tests: (\d+), adrs: (\d+) \}/);
  assert.ok(match, 'XRAY_FACTS not found in core/xray.ts');
  return { tests: Number(match[1]), adrs: Number(match[2]) };
}

async function* testFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* testFiles(path);
    else if (/\.(spec|test)\.(ts|mjs)$/.test(entry.name)) yield path;
  }
}

test('the ADR count shown in the X-ray view matches docs/adr', async () => {
  const { adrs } = await figures();
  const files = (await readdir(join(root, 'docs/adr'))).filter((name) =>
    /^\d{4}-.+\.md$/.test(name),
  );
  assert.equal(adrs, files.length);
});

test('the repository holds at least the number of tests shown in the X-ray view', async () => {
  const { tests } = await figures();
  let count = 0;
  for (const dir of TEST_DIRS) {
    for await (const file of testFiles(join(root, dir))) {
      const source = await readFile(file, 'utf8');
      count += source.match(/^\s*(it|test)\(/gm)?.length ?? 0;
    }
  }
  assert.ok(count >= tests, `found ${count} test cases, the X-ray view says ${tests}+`);
});
