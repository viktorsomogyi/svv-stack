import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeEnv, model, read, repoAgents, repoRoles } from './helpers.mjs';

const H = ['--harness', 'codex,opencode'];
const roles = repoRoles();
const agents = repoAgents();
const stepAgents = agents.filter((a) => a['step-up'] === 'true');

function setup(t) {
  const e = makeEnv();
  t.after(() => e.cleanup());
  return e;
}

// opencode with one provider that serves gpt-m1 with low..high, set as the default.
function basicOpencode(e, variants) {
  e.opencodeJson({ model: 'p1/gpt-m1', provider: { p1: { models: { 'gpt-m1': {} } } } });
  e.list([model('p1', 'gpt-m1', variants)]);
}

// Every role on one value, so no role falls back to a default.
const allRoles = (value) => Object.fromEntries(roles.map((r) => [r, value]));

const names = (dir, ext) => fs.readdirSync(dir).filter((n) => n.endsWith(ext)).sort();

test('install --dry-run into an empty HOME creates nothing', (t) => {
  const e = setup(t);
  const r = e.run(['install', ...H, '--dry-run']);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(fs.readdirSync(e.home), []);
});

test('install writes one agent per role and per agents/*.md, and records the skills folder', (t) => {
  const e = setup(t);
  basicOpencode(e);
  e.modelsToml({ ...allRoles('gpt-m1 medium'), verify: 'gpt-m1 high' });
  const r = e.run(['install', ...H]);
  assert.equal(r.status, 0, r.out);
  const base = [...roles, ...agents.map((a) => a.name)].map((n) => `svv-stack-${n}`);
  const ups = stepAgents.map((a) => `svv-stack-${a.name}-up`);
  assert.ok(stepAgents.length >= 2);
  // opencode: verify is at high and the model tops out there, so no bug-skeptic copy.
  const ocUps = ups.filter((n) => n !== 'svv-stack-bug-skeptic-up');
  assert.deepEqual(names(e.opencodeAgents, '.md'), [...base, ...ocUps].map((n) => `${n}.md`).sort());
  assert.deepEqual(names(e.codexAgents, '.toml'), [...base, ...ups].map((n) => `${n}.toml`).sort());
  const rec = JSON.parse(fs.readFileSync(e.installs, 'utf8'));
  assert.deepEqual(rec.opencode, [path.join(e.home, '.config', 'opencode', 'skills')]);
  assert.deepEqual(rec.codex, [path.join(e.home, '.agents', 'skills')]);
  assert.ok(fs.existsSync(path.join(e.home, '.config', 'opencode', 'skills', 'svv-stack-code-review', 'SKILL.md')));
});

test('CODEX_HOME relocates the codex agents', (t) => {
  const e = setup(t);
  const ch = e.mkdir('codexhome');
  e.modelsToml({ review: 'gpt-m1 high' });
  const r = e.run(['sync-agents', '--harness', 'codex'], { env: { CODEX_HOME: ch } });
  assert.equal(r.status, 0, r.out);
  assert.ok(fs.existsSync(path.join(ch, 'agents', 'svv-stack-review.toml')));
  assert.ok(!fs.existsSync(e.codexAgents));
});

test('models.toml values reach opencode and codex files', (t) => {
  const e = setup(t);
  basicOpencode(e);
  e.modelsToml({ implement: 'gpt-m1 high', review: 'inherit', verify: 'ghost-model medium' });
  const r = e.run(['sync-agents', ...H]);
  assert.equal(r.status, 0, r.out);
  const oc = (n) => read(e.opencodeAgents, `svv-stack-${n}.md`);
  const cx = (n) => read(e.codexAgents, `svv-stack-${n}.toml`);
  for (const n of ['implement', 'implementer']) {
    assert.match(oc(n), /^model: p1\/gpt-m1#high$/m);
    assert.doesNotMatch(oc(n), /^variant:/m);
    assert.match(cx(n), /^model = "gpt-m1"$/m);
    assert.match(cx(n), /^model_reasoning_effort = "high"$/m);
  }
  for (const n of ['review', 'code-reviewer']) {
    assert.doesNotMatch(oc(n), /^model:/m);
    assert.doesNotMatch(oc(n), /^variant:/m);
    assert.doesNotMatch(cx(n), /^model = /m);
    assert.doesNotMatch(cx(n), /^model_reasoning_effort/m);
  }
  assert.doesNotMatch(oc('verify'), /^model:/m);
  assert.doesNotMatch(oc('verify'), /^variant:/m);
  assert.match(oc('verify'), /^# No opencode provider serves ghost-model/m);
  assert.match(cx('verify'), /^model = "ghost-model"$/m);
});

test('every codex agent, on any model, reads its brief from the side file first', (t) => {
  const e = setup(t);
  e.modelsToml({ ...allRoles('gpt-m1 high'), verify: 'claude-opus-5-5 high' });
  const r = e.run(['sync-agents', '--harness', 'codex']);
  assert.equal(r.status, 0, r.out);
  const files = names(e.codexAgents, '.toml');
  assert.ok(files.includes('svv-stack-review-verifier.toml'));
  for (const f of files) {
    const text = read(e.codexAgents, f);
    assert.match(text, /cat "\$\{TMPDIR:-\/tmp\}\/svv-stack-briefs\/<name>\.md"/, f);
    // The side-file note comes first, before the agent's own instructions.
    assert.match(text, /developer_instructions = (''')?\n?"?Codex can seal your task message/, f);
  }
  assert.match(read(e.codexAgents, 'svv-stack-review-verifier.toml'), /^model = "claude-opus-5-5"$/m);
});

test('opencode clamps xhigh to the highest variant the model has, with a warning', (t) => {
  const e = setup(t);
  basicOpencode(e, ['low', 'medium', 'high']);
  e.modelsToml({ implement: 'gpt-m1 xhigh' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  const f = read(e.opencodeAgents, 'svv-stack-implement.md');
  assert.match(f, /^model: p1\/gpt-m1#high$/m);
  assert.match(r.stderr, /no xhigh variant/);
  assert.ok(!fs.existsSync(path.join(e.opencodeAgents, 'svv-stack-implementer-up.md')));
});

test('opencode prefers the provider of the model in opencode.json', (t) => {
  const e = setup(t);
  e.opencodeJson({ model: 'p2/other', provider: { p1: { models: {} }, p2: { models: {} } } });
  e.list([model('p1', 'gpt-m1'), model('p2', 'gpt-m1')]);
  e.modelsToml({ implement: 'gpt-m1 medium' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  assert.match(read(e.opencodeAgents, 'svv-stack-implement.md'), /^model: p2\/gpt-m1#medium$/m);
  // Without a preference it picks deterministically (first by name) and says so.
  e.opencodeJson({ provider: { p1: { models: {} }, p2: { models: {} } } });
  const r2 = e.run(['sync-agents', '--harness', 'opencode']);
  assert.match(read(e.opencodeAgents, 'svv-stack-implement.md'), /^model: p1\/gpt-m1#medium$/m);
  assert.match(r2.stderr, /Providers p1, p2 all serve gpt-m1/);
});

test('opencode reads a V2 config: providers, and model as an object', (t) => {
  const e = setup(t);
  e.opencodeJson({ model: { providerID: 'p2', model: 'other' }, providers: { p1: { models: {} }, p2: { models: { m3: {} } } } });
  e.list([model('p1', 'gpt-m1'), model('p2', 'gpt-m1')]);
  e.modelsToml({ implement: 'gpt-m1 medium', review: 'm3 high' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  assert.match(read(e.opencodeAgents, 'svv-stack-implement.md'), /^model: p2\/gpt-m1#medium$/m);
  assert.doesNotMatch(r.stderr, /Providers p1, p2 all serve gpt-m1/);
  // m3 is only in the config's providers, not in opencode's list.
  assert.match(read(e.opencodeAgents, 'svv-stack-review.md'), /^model: p2\/m3#high$/m);
});

test('opencode reads opencode.jsonc under XDG_CONFIG_HOME, comments and all', (t) => {
  const e = setup(t);
  const xdg = e.mkdir('xdg');
  fs.mkdirSync(path.join(xdg, 'opencode'));
  fs.writeFileSync(
    path.join(xdg, 'opencode', 'opencode.jsonc'),
    '{\n  // the default\n  "model": "p2/other", /* "p1/other" */\n  "provider": { "p1": { "models": {} }, "p2": { "models": { "m3": {}, }, }, },\n  "url": "http://x//y", "note": "a,} /* b */ c,]",\n}\n',
  );
  e.list([model('p1', 'gpt-m1'), model('p2', 'gpt-m1')]);
  e.modelsToml({ implement: 'gpt-m1 medium', review: 'm3 high' });
  const r = e.run(['sync-agents', '--harness', 'opencode'], { env: { XDG_CONFIG_HOME: xdg } });
  assert.equal(r.status, 0, r.out);
  const dir = path.join(xdg, 'opencode', 'agents');
  assert.match(read(dir, 'svv-stack-implement.md'), /^model: p2\/gpt-m1#medium$/m);
  assert.match(read(dir, 'svv-stack-review.md'), /^model: p2\/m3#high$/m);
  assert.doesNotMatch(r.stderr, /Couldn't parse/);
  assert.ok(!fs.existsSync(e.opencodeAgents));
});

test('opencode agents of read-only roles and agents deny edits; the others keep them', (t) => {
  const e = setup(t);
  basicOpencode(e);
  e.modelsToml(allRoles('gpt-m1 medium'));
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  const deny = /^permissions:\n  - action: edit\n    resource: "\*"\n    effect: deny$/m;
  const ro = ['review', 'explore', 'investigate', 'inventory', 'bug-hunter', 'code-reviewer', 'review-verifier'];
  const rw = ['implement', 'verify', 'cleanup', 'implementer', 'bug-skeptic', 'comment-sicko', 'implementer-up'];
  for (const n of ro) assert.match(read(e.opencodeAgents, `svv-stack-${n}.md`), deny, n);
  for (const n of rw) assert.doesNotMatch(read(e.opencodeAgents, `svv-stack-${n}.md`), /^permissions:/m, n);
  assert.match(read(e.opencodeAgents, 'svv-stack-explore.md'), /This role is read-only/);
  // The read-only marks in the repo are the ones this test expects.
  assert.deepEqual(agents.filter((a) => a['read-only'] === 'true').map((a) => a.name).sort(), ['bug-hunter', 'code-reviewer', 'review-verifier']);
});

test('codex step-up copies are one effort higher, except at xhigh or inherit', (t) => {
  const e = setup(t);
  e.modelsToml({ ...allRoles('gpt-m1 medium'), verify: 'gpt-m1 high' });
  assert.equal(e.run(['sync-agents', '--harness', 'codex']).status, 0);
  const up = (n) => path.join(e.codexAgents, `svv-stack-${n}-up.toml`);
  assert.match(read(up('implementer')), /^model_reasoning_effort = "high"$/m);
  assert.match(read(up('implementer')), /^model = "gpt-m1"$/m);
  assert.match(read(up('bug-skeptic')), /^model_reasoning_effort = "xhigh"$/m);
  assert.match(read(e.codexAgents, 'svv-stack-implementer.toml'), /^model_reasoning_effort = "medium"$/m);
  e.modelsToml({ implement: 'inherit', verify: 'gpt-m1 xhigh' });
  assert.equal(e.run(['sync-agents', '--harness', 'codex']).status, 0);
  assert.ok(!fs.existsSync(up('implementer')));
  assert.ok(!fs.existsSync(up('bug-skeptic')));
});

test('opencode step-up copies need the higher variant in the model list', (t) => {
  const e = setup(t);
  basicOpencode(e, ['low', 'medium', 'high']);
  e.modelsToml({ implement: 'gpt-m1 medium', verify: 'gpt-m1 high' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  const up = read(e.opencodeAgents, 'svv-stack-implementer-up.md');
  assert.match(up, /^model: p1\/gpt-m1#high$/m);
  // verify at high would step to xhigh, which clamps back to high: no copy.
  assert.ok(!fs.existsSync(path.join(e.opencodeAgents, 'svv-stack-bug-skeptic-up.md')));
});

test('opencode writes no step-up copy when the variants are unknown', (t) => {
  const e = setup(t);
  e.opencodeJson({ model: 'p1/m0', provider: { p1: { models: { m0: {}, m2: {} } } } });
  e.list([model('p1', 'm0')]);
  e.modelsToml({ implement: 'm2 medium' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  const base = read(e.opencodeAgents, 'svv-stack-implementer.md');
  assert.match(base, /^model: p1\/m2#medium$/m);
  assert.ok(!fs.existsSync(path.join(e.opencodeAgents, 'svv-stack-implementer-up.md')));
});

test('a configured provider missing from the list gives one note naming it; an unused one gives none', { timeout: 60000 }, (t) => {
  const e = setup(t);
  e.opencodeJson({
    model: 'p1/gpt-m1',
    provider: { p1: { models: { 'gpt-m1': {} } }, p3: { models: { m3: {} } }, lmstudio: { models: { local: {} } } },
  });
  e.list([model('p1', 'gpt-m1'), model('lmstudio', 'other')]);
  e.modelsToml({ implement: 'm3 medium' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  assert.match(read(e.opencodeAgents, 'svv-stack-implement.md'), /^model: p3\/m3#medium$/m);
  assert.equal(r.stderr.match(/lacks the p3 models/g)?.length, 1, r.stderr);
  assert.doesNotMatch(r.out, /lmstudio/);
});

test('non-JSON model list falls back to opencode.json with a note', (t) => {
  const e = setup(t);
  basicOpencode(e);
  e.list('this is not json');
  e.modelsToml({ implement: 'gpt-m1 medium' });
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  assert.match(r.stderr, /something other than JSON/);
  const f = read(e.opencodeAgents, 'svv-stack-implement.md');
  assert.match(f, /^model: p1\/gpt-m1#medium$/m);
});

test('a same-named file without the marker is never overwritten', (t) => {
  const e = setup(t);
  basicOpencode(e);
  fs.mkdirSync(e.opencodeAgents, { recursive: true });
  fs.mkdirSync(e.codexAgents, { recursive: true });
  const mine = path.join(e.opencodeAgents, 'svv-stack-review.md');
  const mineCodex = path.join(e.codexAgents, 'svv-stack-review.toml');
  fs.writeFileSync(mine, 'hand written\n');
  fs.writeFileSync(mineCodex, 'hand written\n');
  const r = e.run(['sync-agents', ...H]);
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(mine, 'utf8'), 'hand written\n');
  assert.equal(fs.readFileSync(mineCodex, 'utf8'), 'hand written\n');
  assert.match(r.stderr, /Skip .*svv-stack-review\.md/);
  assert.ok(fs.existsSync(path.join(e.opencodeAgents, 'svv-stack-verify.md')));
});

test('a stale generated agent is removed, and foreign files are kept', (t) => {
  const e = setup(t);
  basicOpencode(e);
  fs.mkdirSync(e.opencodeAgents, { recursive: true });
  const stale = path.join(e.opencodeAgents, 'svv-stack-gone.md');
  const foreign = path.join(e.opencodeAgents, 'mine.md');
  const foreignPrefixed = path.join(e.opencodeAgents, 'svv-stack-custom.md');
  fs.writeFileSync(stale, '---\n# Generated by svv-stack sync-agents from x.\n---\n');
  fs.writeFileSync(foreign, 'x');
  fs.writeFileSync(foreignPrefixed, 'x');
  const r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  assert.ok(!fs.existsSync(stale));
  assert.ok(fs.existsSync(foreign));
  assert.ok(fs.existsSync(foreignPrefixed));
});

test('install record keeps agents alive across project and user installs', (t) => {
  const e = setup(t);
  basicOpencode(e);
  const A = e.mkdir('A');
  const B = e.mkdir('B');
  const skillsA = path.join(A, '.opencode', 'skills');
  const review = path.join(e.opencodeAgents, 'svv-stack-review.md');

  let r = e.run(['install', '--harness', 'opencode', '--scope', 'project'], { cwd: A });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(JSON.parse(read(e.installs)).opencode, [skillsA]);
  assert.ok(fs.existsSync(review));

  // sync-agents from another directory still syncs, via the record.
  fs.rmSync(review);
  r = e.run(['sync-agents'], { cwd: B });
  assert.equal(r.status, 0, r.out);
  assert.ok(fs.existsSync(review), r.out);

  // Add a user install, then uninstall it from B: agents stay, A is named.
  r = e.run(['install', '--harness', 'opencode'], { cwd: B });
  assert.equal(r.status, 0, r.out);
  r = e.run(['uninstall', '--harness', 'opencode', '--scope', 'user'], { cwd: B });
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /Keep the opencode agents/);
  assert.ok(r.stdout.includes(skillsA), r.stdout);
  assert.ok(fs.existsSync(review));

  // Uninstalling A removes the agents.
  r = e.run(['uninstall', '--harness', 'opencode', '--scope', 'project'], { cwd: A });
  assert.equal(r.status, 0, r.out);
  assert.ok(!fs.existsSync(review));
  assert.deepEqual(names(e.opencodeAgents, '.md'), []);
  assert.deepEqual(JSON.parse(read(e.installs)).opencode, []);
});

test('with agents but no installs, bare sync-agents removes them and --harness generates them', (t) => {
  const e = setup(t);
  basicOpencode(e);
  let r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.equal(r.status, 0, r.out);
  const files = names(e.opencodeAgents, '.md');
  assert.ok(files.length >= roles.length + agents.length);
  r = e.run(['sync-agents']);
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /No opencode install of svv-stack is left/);
  assert.deepEqual(names(e.opencodeAgents, '.md'), []);
  r = e.run(['sync-agents', '--harness', 'opencode']);
  assert.deepEqual(names(e.opencodeAgents, '.md'), files);
});

test('allow-reads adds the installer copy, the plugin cache, and the config folder, and keeps other keys', (t) => {
  const e = setup(t);
  const claudeHome = path.join(e.home, '.claude');
  fs.mkdirSync(claudeHome, { recursive: true });
  const file = path.join(claudeHome, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ env: { KEEP: '1' }, permissions: { additionalDirectories: ['/already/here'] } }));
  const r = e.run(['allow-reads'], { env: { CLAUDE_CONFIG_DIR: claudeHome } });
  assert.equal(r.status, 0, r.out);
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(s.env.KEEP, '1');
  assert.deepEqual(s.permissions.additionalDirectories, [
    '/already/here',
    path.join(e.home, '.svv-stack'),
    path.join(claudeHome, 'plugins', 'cache', 'svv-stack'),
    path.join(e.home, '.config', 'svv-stack'),
  ]);
});
