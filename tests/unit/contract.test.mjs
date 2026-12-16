import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO, frontmatter, read, repoAgents, repoRoles } from './helpers.mjs';

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test('every agent has name, description, and a documented role, and no model field', () => {
  const roles = repoRoles();
  assert.ok(roles.length > 0);
  for (const a of repoAgents()) {
    assert.ok(a.name, `${a.file} name`);
    assert.ok(a.description, `${a.file} description`);
    assert.ok(a.role, `${a.file} role`);
    assert.ok(!('model' in a), `${a.file} has a model field`);
    assert.ok(roles.includes(a.role), `${a.file}: role ${a.role} is not in docs/models.md`);
  }
});

test('every skill name equals its folder', () => {
  const dir = path.join(REPO, 'skills');
  for (const n of fs.readdirSync(dir)) {
    const f = path.join(dir, n, 'SKILL.md');
    if (!fs.existsSync(f)) continue;
    assert.equal(frontmatter(read(f)).name, n);
  }
});

test('the four manifests share one version', () => {
  const files = ['package.json', 'plugin.json', '.claude-plugin/plugin.json', '.cursor-plugin/plugin.json'];
  const versions = files.map((f) => JSON.parse(read(REPO, f)).version);
  assert.ok(versions.every((v) => typeof v === 'string'), versions.join());
  assert.equal(new Set(versions).size, 1, `versions differ: ${versions.join(', ')}`);
});

test('no skill or agent file names a harness tool or a model ID', () => {
  const files = [...walk(path.join(REPO, 'skills')), ...walk(path.join(REPO, 'agents'))].filter((f) => f.endsWith('.md'));
  assert.ok(files.length > 0);
  const tools = /\b(Agent|Task|AskUserQuestion|AskQuestion|spawn_agent|subagent_type|Skill)\b/;
  const models = /claude-(opus|sonnet|haiku|fable)-|gpt-\d/;
  for (const f of files) {
    const rel = path.relative(REPO, f);
    read(f).split('\n').forEach((line, i) => {
      if (rel === path.join('skills', 'hunt-and-verify', 'SKILL.md') && line === '### Agent routing') return;
      assert.doesNotMatch(line, tools, `${rel}:${i + 1} names a harness tool`);
      assert.doesNotMatch(line, models, `${rel}:${i + 1} names a model ID`);
    });
  }
});
