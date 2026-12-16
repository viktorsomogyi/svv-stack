#!/usr/bin/env node
// Runs svv-stack scenarios headless in each installed harness and checks the
// routes they took. Spends real model calls. See tests/README.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { makeFixture } from './fixture.mjs';
import { HARNESSES } from './harnesses.mjs';
import { SCENARIOS, context, expectRoute } from './scenarios.mjs';

const USAGE = `Usage: node tests/harness/run.mjs [options]

  --harness <list>    claude,codex,opencode,cursor (default: those on PATH)
  --scenario <list>   ${SCENARIOS.map((s) => s.id).join(',')} (default: all but fix-bug)
  --full              Include the scenarios marked full, such as fix-bug.
  --out <dir>         Where to keep fixtures, streams, and the report.
  --svv-stack <dir>   The svv-stack copy the harnesses load (default: ~/.svv-stack).
  --rejudge <dir>     Recheck an earlier run's streams without running anything.
`;

function parse(argv) {
  const o = { harness: null, scenario: null, full: false, out: null, svv: path.join(os.homedir(), '.svv-stack') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--full') o.full = true;
    else if (a === '--harness') o.harness = argv[++i].split(',');
    else if (a === '--scenario') o.scenario = argv[++i].split(',');
    else if (a === '--out') o.out = path.resolve(argv[++i]);
    else if (a === '--svv-stack') o.svv = path.resolve(argv[++i]);
    else if (a === '--rejudge') o.rejudge = path.resolve(argv[++i]);
    else {
      console.log(USAGE);
      process.exit(a === '--help' || a === '-h' ? 0 : 2);
    }
  }
  return o;
}

const onPath = (bin) => spawnSync('sh', ['-c', `command -v ${bin}`]).status === 0;

function run(h, sc, ctx, root, attempt = 1) {
  const harness = HARNESSES[h];
  const dir = path.join(root, h, attempt > 1 ? `${sc.id}-retry${attempt - 1}` : sc.id);
  const repo = makeFixture(path.join(dir, 'repo'));
  const scratch = path.join(dir, 'tmp');
  fs.mkdirSync(scratch, { recursive: true });
  fs.appendFileSync(path.join(repo, '.git', 'info', 'exclude'), '.claude/\n.cursor/\n.codex/\n.opencode/\n');
  harness.setup?.(repo);
  const prompt = sc.prompt(h, ctx);
  fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt);
  const last = path.join(dir, 'last.txt');
  const since = Date.now();
  return new Promise((resolve) => {
    const child = spawn(harness.bin, harness.args({ prompt, svv: ctx.svv, scratch, writes: sc.writes, last }), {
      cwd: repo,
      env: { ...process.env, TMPDIR: scratch },
      stdio: [harness.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    const out = [];
    const err = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    if (harness.stdin) child.stdin.end(prompt);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, sc.timeout);
    child.on('close', (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(out).toString();
      fs.writeFileSync(path.join(dir, 'events.jsonl'), stdout);
      fs.writeFileSync(path.join(dir, 'stderr.txt'), Buffer.concat(err).toString());
      const trace = harness.trace(stdout, { since, last });
      resolve(judge(h, sc, ctx, { ...trace, repo, dir, code, timedOut, seconds: Math.round((Date.now() - since) / 1000) }));
    });
  });
}

function judge(h, sc, ctx, r) {
  const checks = [];
  const live = r.spawns.filter((s) => !s.denied);
  let after = -1;
  for (const route of sc.routes) {
    const options = route.eitherStep ? [0, 1].map((step) => expectRoute(h, { ...route, step }, ctx)) : [expectRoute(h, route, ctx)];
    const from = sc.ordered ? after + 1 : 0;
    const idx = live.findIndex((s, i) => i >= from && options.some((o) => o.test(s).length === 0));
    if (idx >= 0) after = idx;
    const closest = live.map((s) => options[0].test(s)).sort((a, b) => a.length - b.length)[0];
    checks.push({
      name: `spawns ${route.name}${route.step ? ' one step higher' : ''}: ${options.map((o) => o.desc).join(' or ')}`,
      pass: idx >= 0,
      detail: idx >= 0 ? '' : live.length ? `closest spawn: ${closest.join('; ')}` : 'no spawn ran',
    });
  }
  // Every spawn of a named svv-stack agent, not only the ones the scenario
  // names, must run on its role's route, at the role's effort or one step up.
  const wrong = live.flatMap((s) => {
    if (s.kind !== 'native' || !s.agent) return [];
    const name = s.agent.replace(/^svv-stack[:-]/, '').replace(/-up$/, '');
    const role = ctx.agentRoles.get(name);
    if (!role) return [];
    const options = [0, 1].map((step) => expectRoute(h, { name, role, step, named: true }, ctx));
    return options.some((o) => o.test(s).length === 0) ? [] : [`${s.agent} on ${s.model ?? 'the session model'}${s.effort ? ` ${s.effort}` : ''}, wanted ${options[0].desc}`];
  });
  checks.push({ name: 'every agent spawn uses its role\'s route', pass: wrong.length === 0, detail: wrong.join('; ') });
  // Where the harness records a child's reply, a child that couldn't read
  // its brief did no work, whatever the coordinator reports.
  const blind = live.filter((s) => s.reply && /(opaque|encrypted|unreadable|no readable|couldn't read|could not read)/i.test(s.reply));
  checks.push({ name: 'every spawned agent could read its brief', pass: blind.length === 0, detail: blind.map((s) => `${s.agent} on ${s.model}: ${s.reply.slice(0, 120).replace(/\s+/g, ' ')}`).join('; ') });
  for (const [name, pass] of sc.checks(r)) checks.push({ name, pass: Boolean(pass), detail: '' });
  if (r.timedOut) checks.push({ name: `finished within ${sc.timeout / 60e3} min`, pass: false, detail: '' });
  const pass = checks.every((c) => c.pass);
  const status = pass ? 'pass' : r.infra ? 'ERROR' : 'FAIL';
  const result = { harness: h, scenario: sc.id, pass, status, infra: r.infra || null, checks, spawns: r.spawns, final: r.final, notes: r.notes, exit: r.code, seconds: r.seconds, dir: r.dir };
  fs.writeFileSync(path.join(r.dir, 'result.json'), JSON.stringify(result, null, 2));
  return result;
}

function report(results, root) {
  const md = ['# svv-stack harness run', '', `Run on ${new Date().toISOString()}. Files: \`${root}\`.`, ''];
  const scen = [...new Set(results.map((r) => r.scenario))];
  const hs = [...new Set(results.map((r) => r.harness))];
  md.push(`| Scenario | ${hs.join(' | ')} |`, `| --- | ${hs.map(() => '---').join(' | ')} |`);
  for (const s of scen) {
    md.push(`| ${s} | ${hs.map((h) => {
      const r = results.find((x) => x.harness === h && x.scenario === s);
      return r ? `${r.status} (${r.seconds}s)` : '-';
    }).join(' | ')} |`);
  }
  for (const r of results) {
    md.push('', `## ${r.harness} / ${r.scenario}: ${r.status}`, '');
    if (r.infra) md.push(`Provider or harness error, not an svv-stack result: ${r.infra}`, '');
    for (const c of r.checks) md.push(`- ${c.pass ? 'pass' : 'FAIL'}: ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
    md.push('', 'Spawns:', '');
    for (const s of r.spawns) md.push(`- ${s.kind}${s.denied ? ' (denied)' : ''}: agent=${s.agent ?? '-'} model=${s.model ?? '-'} effort=${s.effort ?? '-'}${s.slug ? ` slug=${s.slug}` : ''} [${s.source}]`);
    if (!r.spawns.length) md.push('- none');
    for (const n of r.notes) md.push('', `Note: ${n}`);
    md.push('', 'Final answer:', '', '```text', (r.final || '(none)').trim().slice(0, 1500), '```');
  }
  fs.writeFileSync(path.join(root, 'report.md'), md.join('\n') + '\n');
  return md.slice(0, 6 + scen.length).join('\n');
}

const o = parse(process.argv.slice(2));
const harnesses = (o.harness || Object.keys(HARNESSES)).filter((h) => {
  if (!HARNESSES[h]) throw new Error(`unknown harness ${h}`);
  if (onPath(HARNESSES[h].bin)) return true;
  console.warn(`Skip ${h}: ${HARNESSES[h].bin} isn't on PATH.`);
  return false;
});
if (o.rejudge) {
  const hs = fs.readdirSync(o.rejudge).filter((h) => HARNESSES[h]);
  const ctx = context({ svv: o.svv, harnesses: hs });
  const results = [];
  for (const h of hs) {
    for (const sc of SCENARIOS) {
      const dir = path.join(o.rejudge, h, sc.id);
      if (!fs.existsSync(path.join(dir, 'events.jsonl'))) continue;
      const old = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
      const since = fs.statSync(path.join(dir, 'prompt.txt')).mtimeMs;
      const trace = HARNESSES[h].trace(fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8'), { since, last: path.join(dir, 'last.txt') });
      results.push(judge(h, sc, ctx, { ...trace, repo: path.join(dir, 'repo'), dir, code: old.exit, timedOut: false, seconds: old.seconds }));
    }
  }
  console.log(report(results, o.rejudge) + `\n\nReport: ${path.join(o.rejudge, 'report.md')}`);
  process.exit(results.every((r) => r.pass) ? 0 : 1);
}
const scenarios = SCENARIOS.filter((s) => (o.scenario ? o.scenario.includes(s.id) : o.full || !s.full));
const root = o.out || path.join(os.tmpdir(), 'svv-stack-harness', new Date().toISOString().replace(/[:.]/g, '-'));
// Claude Code treats every path under ~/.claude as sensitive and refuses to
// edit there, which would fail the scenarios for the wrong reason.
if (path.resolve(root).startsWith(path.join(os.homedir(), '.claude') + path.sep)) {
  console.error(`Choose an --out folder outside ${path.join(os.homedir(), '.claude')}: Claude Code won't edit files there.`);
  process.exit(2);
}
fs.mkdirSync(root, { recursive: true });
const ctx = context({ svv: o.svv, harnesses });
console.log(`Running ${scenarios.map((s) => s.id).join(', ')} on ${harnesses.join(', ')}. Files: ${root}`);

const results = (
  await Promise.all(
    harnesses.map(async (h) => {
      const mine = [];
      for (const sc of scenarios) {
        let r = await run(h, sc, ctx, root);
        if (r.status === 'ERROR') {
          console.log(`ERROR ${h} ${sc.id}: ${r.infra}. Retrying once.`);
          r = await run(h, sc, ctx, root, 2);
        }
        console.log(`${r.status} ${h} ${sc.id} (${r.seconds}s)`);
        mine.push(r);
      }
      return mine;
    }),
  )
).flat();
console.log('\n' + report(results, root) + `\n\nReport: ${path.join(root, 'report.md')}`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
