#!/usr/bin/env node
// Installs svv-stack into Claude Code, Codex, and opencode.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const STABLE = path.resolve(process.env.SVV_STACK_HOME || path.join(HOME, '.svv-stack'));
const PREFIX = 'svv-stack-';
const MARKER = '.svv-stack-owned';
const SHIPPED = ['skills', 'agents', 'docs', 'licenses', 'plugin.json', '.claude-plugin', '.cursor-plugin', 'README.md', 'package.json'];
const HARNESSES = ['claude', 'codex', 'opencode'];

const USAGE = `Usage: svv-stack <command> [options]

Commands:
  install      Install or update svv-stack (default).
  uninstall    Remove what install created.
  status       Show what is installed.

Options:
  --harness <list>   Comma-separated: claude, codex, opencode, or all.
                     Default: the harnesses found on this machine.
  --scope <scope>    user (default), project, or local. For codex and opencode,
                     project and local both mean the current directory.
  --dry-run          Print what would change and change nothing.
  --purge            With uninstall: also delete ${STABLE}.
  -h, --help         Show this help.
`;

function parse(argv) {
  const o = { cmd: 'install', harness: null, scope: 'user', dryRun: false, purge: false };
  const args = [...argv];
  if (args[0] && !args[0].startsWith('-')) o.cmd = args.shift();
  while (args.length) {
    const a = args.shift();
    if (a === '--harness') o.harness = args.shift();
    else if (a === '--scope') o.scope = args.shift();
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--purge') o.purge = true;
    else if (a === '-h' || a === '--help') o.cmd = 'help';
    else fail(`Unknown option: ${a}`);
  }
  if (!['install', 'uninstall', 'status', 'help'].includes(o.cmd)) fail(`Unknown command: ${o.cmd}`);
  if (!['user', 'project', 'local'].includes(o.scope)) fail(`Unknown scope: ${o.scope}`);
  return o;
}

function fail(msg) {
  console.error(`svv-stack: ${msg}`);
  process.exit(1);
}

function onPath(bin) {
  return spawnSync(bin, ['--version'], { stdio: 'ignore' }).status === 0;
}

function pickHarnesses(spec) {
  if (spec === 'all') return HARNESSES;
  if (spec) {
    const list = spec.split(',').map((s) => s.trim());
    for (const h of list) if (!HARNESSES.includes(h)) fail(`Unknown harness: ${h}`);
    return list;
  }
  const found = [];
  if (onPath('claude')) found.push('claude');
  if (onPath('codex') || fs.existsSync(path.join(HOME, '.codex'))) found.push('codex');
  if (onPath('opencode') || fs.existsSync(path.join(HOME, '.config', 'opencode'))) found.push('opencode');
  if (!found.length) fail('No supported harness found. Pass --harness claude|codex|opencode.');
  return found;
}

function skillsDir(harness, scope) {
  const project = scope !== 'user';
  if (harness === 'codex') return project ? path.join(process.cwd(), '.agents', 'skills') : path.join(HOME, '.agents', 'skills');
  return project ? path.join(process.cwd(), '.opencode', 'skills') : path.join(HOME, '.config', 'opencode', 'skills');
}

const owned = (dir) => fs.existsSync(path.join(dir, MARKER));

function listSkills() {
  const dir = path.join(ROOT, 'skills');
  return fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'SKILL.md')));
}

// Rewrites a skill for a harness without a plugin namespace.
function transform(text) {
  const fm = text.match(/^---\n[\s\S]*?\n---\n/);
  let head = fm ? fm[0].replace(/^name: (.+)$/m, `name: ${PREFIX}$1`) : '';
  let body = fm ? text.slice(fm[0].length) : text;
  const rewrite = (s) =>
    s
      .replaceAll('](../../docs/', `](${STABLE}/docs/`)
      .replaceAll('<svv-stack>', STABLE)
      .replace(/svv-stack:([a-z][a-z-]*)/g, `${PREFIX}$1`);
  return rewrite(head) + rewrite(body);
}

function copyTree(src, dest, mapMd) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyTree(s, d, mapMd);
    else if (mapMd && e.name.endsWith('.md')) fs.writeFileSync(d, mapMd(fs.readFileSync(s, 'utf8')));
    else fs.copyFileSync(s, d);
  }
}

function version() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
}

function installStable(o) {
  if (ROOT === STABLE) return console.log(`Using ${STABLE} in place.`);
  if (fs.existsSync(STABLE) && fs.readdirSync(STABLE).length && !owned(STABLE)) {
    fail(`${STABLE} exists and svv-stack didn't create it. Move it or set SVV_STACK_HOME.`);
  }
  console.log(`${o.dryRun ? 'Would copy' : 'Copy'} svv-stack ${version()} to ${STABLE}`);
  if (o.dryRun) return;
  for (const item of SHIPPED) fs.rmSync(path.join(STABLE, item), { recursive: true, force: true });
  fs.mkdirSync(STABLE, { recursive: true });
  for (const item of SHIPPED) {
    const src = path.join(ROOT, item);
    if (!fs.existsSync(src)) continue;
    if (fs.statSync(src).isDirectory()) copyTree(src, path.join(STABLE, item));
    else fs.copyFileSync(src, path.join(STABLE, item));
  }
  fs.writeFileSync(path.join(STABLE, MARKER), `${version()}\n`);
}

function installSkills(harness, o) {
  const base = skillsDir(harness, o.scope);
  for (const name of listSkills()) {
    const dest = path.join(base, PREFIX + name);
    if (fs.existsSync(dest) && !owned(dest)) {
      console.warn(`Skip ${dest}: it exists and svv-stack didn't create it.`);
      continue;
    }
    console.log(`${o.dryRun ? 'Would install' : 'Install'} ${PREFIX}${name} -> ${base}`);
    if (o.dryRun) continue;
    fs.rmSync(dest, { recursive: true, force: true });
    copyTree(path.join(ROOT, 'skills', name), dest, transform);
    fs.writeFileSync(path.join(dest, MARKER), `${version()}\n`);
  }
}

function removeSkills(harness, o) {
  const base = skillsDir(harness, o.scope);
  if (!fs.existsSync(base)) return;
  for (const n of fs.readdirSync(base)) {
    const dir = path.join(base, n);
    if (!n.startsWith(PREFIX) || !owned(dir)) continue;
    console.log(`${o.dryRun ? 'Would remove' : 'Remove'} ${dir}`);
    if (!o.dryRun) fs.rmSync(dir, { recursive: true, force: true });
  }
}

function claude(args, o) {
  console.log(`${o.dryRun ? 'Would run' : 'Run'}: claude ${args.join(' ')}`);
  if (o.dryRun) return true;
  const r = spawnSync('claude', args, { encoding: 'utf8' });
  if (r.status !== 0) console.warn((r.stderr || r.stdout || '').trim());
  return r.status === 0;
}

function installClaude(o) {
  if (!o.dryRun && !onPath('claude')) return console.warn('Skip Claude Code: the claude CLI isn\'t on PATH.');
  const scope = ['--scope', o.scope];
  if (!claude(['plugin', 'marketplace', 'add', STABLE, ...scope], o)) {
    claude(['plugin', 'marketplace', 'update', 'svv-stack'], o);
  }
  claude(['plugin', 'install', 'svv-stack@svv-stack', ...scope], o);
}

function removeClaude(o) {
  if (!o.dryRun && !onPath('claude')) return;
  claude(['plugin', 'uninstall', 'svv-stack@svv-stack', '--scope', o.scope], o);
  claude(['plugin', 'marketplace', 'remove', 'svv-stack'], o);
}

function status(harnesses, o) {
  console.log(`Copy: ${owned(STABLE) ? `${STABLE} (${fs.readFileSync(path.join(STABLE, MARKER), 'utf8').trim()})` : 'none'}`);
  for (const h of harnesses) {
    if (h === 'claude') {
      const r = onPath('claude') ? spawnSync('claude', ['plugin', 'list'], { encoding: 'utf8' }) : null;
      console.log(`claude: ${r && r.stdout.includes('svv-stack') ? 'installed' : 'not installed'}`);
    } else {
      const base = skillsDir(h, o.scope);
      const n = fs.existsSync(base) ? fs.readdirSync(base).filter((x) => x.startsWith(PREFIX) && owned(path.join(base, x))).length : 0;
      console.log(`${h}: ${n} skills in ${base}`);
    }
  }
}

const o = parse(process.argv.slice(2));
if (o.cmd === 'help') {
  console.log(USAGE);
} else {
  const harnesses = pickHarnesses(o.harness);
  if (o.cmd === 'status') status(harnesses, o);
  else if (o.cmd === 'install') {
    installStable(o);
    for (const h of harnesses) h === 'claude' ? installClaude(o) : installSkills(h, o);
    console.log(`\nDone. Run ${harnesses.includes('claude') ? 'svv-stack:setup' : 'the svv-stack-setup skill'} once to write the models file.`);
  } else {
    for (const h of harnesses) h === 'claude' ? removeClaude(o) : removeSkills(h, o);
    if (o.purge && !o.dryRun) fs.rmSync(STABLE, { recursive: true, force: true });
    else if (o.purge) console.log(`Would remove ${STABLE}`);
  }
}
