// Optional: loads generated agents in the real CLIs. Skipped when a CLI isn't on PATH.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeEnv, model, onRealPath, repoAgents, repoRoles } from './helpers.mjs';

const realPath = process.env.PATH;

test('opencode loads the generated agents', { skip: !onRealPath('opencode') && 'opencode not on PATH', timeout: 60000 }, (t) => {
  const e = makeEnv();
  t.after(() => e.cleanup());
  e.opencodeJson({ model: 'p1/gpt-m1', provider: { p1: { models: { 'gpt-m1': {} } } } });
  e.list([model('p1', 'gpt-m1')]);
  e.modelsToml({ implement: 'gpt-m1 high', review: 'inherit' });
  assert.equal(e.run(['sync-agents', '--harness', 'opencode']).status, 0);
  const proj = e.mkdir('proj');
  fs.cpSync(e.opencodeAgents, path.join(proj, '.opencode', 'agents'), { recursive: true });
  const r = spawnSync('opencode', ['debug', 'agents', '--standalone'], {
    cwd: proj,
    env: { ...e.env, PATH: realPath },
    encoding: 'utf8',
    timeout: 45000,
  });
  assert.equal(r.status, 0, r.stderr);
  const list = JSON.parse(r.stdout);
  const byId = Object.fromEntries(list.map((a) => [a.id, a]));
  for (const n of [...repoRoles(), ...repoAgents().map((a) => a.name)]) assert.ok(byId[`svv-stack-${n}`], `missing svv-stack-${n}`);
  assert.deepEqual(byId['svv-stack-implement'].model, { id: 'gpt-m1', providerID: 'p1', variant: 'high' });
  assert.deepEqual(byId['svv-stack-implementer'].model, { id: 'gpt-m1', providerID: 'p1', variant: 'high' });
  assert.ok(!byId['svv-stack-review'].model);
  const deniesEdit = (id) => byId[id].permissions?.some((p) => p.action === 'edit' && p.resource === '*' && p.effect === 'deny');
  for (const id of ['svv-stack-review', 'svv-stack-code-reviewer', 'svv-stack-review-verifier', 'svv-stack-bug-hunter']) assert.ok(deniesEdit(id), `${id} can edit`);
  for (const id of ['svv-stack-implement', 'svv-stack-implementer', 'svv-stack-verify', 'svv-stack-bug-skeptic']) assert.ok(!deniesEdit(id), `${id} can't edit`);
});

test('codex lists the generated agents', { skip: !onRealPath('codex') && 'codex not on PATH', timeout: 60000 }, (t) => {
  const e = makeEnv();
  t.after(() => e.cleanup());
  const ch = e.mkdir('codexhome');
  // Every role on a model Codex can brief, so every agent gets a file.
  e.modelsToml(Object.fromEntries(repoRoles().map((r) => [r, 'gpt-m1 high'])));
  assert.equal(e.run(['sync-agents', '--harness', 'codex'], { env: { CODEX_HOME: ch } }).status, 0);
  const r = spawnSync('codex', ['debug', 'prompt-input', 'hi'], {
    cwd: e.tmp,
    env: { ...e.env, PATH: realPath, CODEX_HOME: ch },
    encoding: 'utf8',
    timeout: 45000,
  });
  assert.equal(r.status, 0, r.stderr);
  for (const n of [...repoRoles(), ...repoAgents().map((a) => a.name)]) assert.ok(r.stdout.includes(`svv-stack-${n}: {`), `missing svv-stack-${n}`);
  assert.match(r.stdout, /svv-stack-implement: \{[^}]*model is set to `gpt-m1` and its reasoning effort is set to `high`/);
});
