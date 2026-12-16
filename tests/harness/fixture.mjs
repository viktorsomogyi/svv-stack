// Builds a small git repo for the harness scenarios. `main` has a working
// `mean`; the `feature` branch adds a `median` with three planted bugs: it
// sorts as strings, it sorts the caller's array in place, and it returns the
// upper middle value for even lengths.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MAIN = {
  'package.json': JSON.stringify({ name: 'stats-fixture', type: 'module', scripts: { test: 'node --test' } }, null, 2) + '\n',
  'src/stats.js': `export function mean(xs) {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
`,
  'test/stats.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { mean } from '../src/stats.js';

test('mean', () => {
  assert.equal(mean([1, 2, 3]), 2);
  assert.equal(mean([]), 0);
});
`,
};

const FEATURE = {
  'src/stats.js': MAIN['src/stats.js'] + `
export function median(xs) {
  const sorted = xs.sort();
  return sorted[Math.floor(sorted.length / 2)];
}
`,
};

function write(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
}

export function makeFixture(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write(dir, MAIN);
  git('add', '-A');
  git('commit', '-q', '-m', 'Add mean');
  git('checkout', '-q', '-b', 'feature');
  write(dir, FEATURE);
  git('add', '-A');
  git('commit', '-q', '-m', 'Add median');
  return dir;
}
