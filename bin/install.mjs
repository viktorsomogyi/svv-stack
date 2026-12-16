#!/usr/bin/env node
// Installs svv-stack into Claude Code, Codex, and opencode, and generates the
// Codex and opencode agents that route each role to its model.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { NATIVE, countAgents, removeAgents, syncAgents } from './native-agents.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const STABLE = path.resolve(process.env.SVV_STACK_HOME || path.join(HOME, '.svv-stack'));
const CLAUDE_HOME = path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude'));
const CLAUDE_SETTINGS = path.join(CLAUDE_HOME, 'settings.json');
// Claude Code refuses or prompts for reads outside the working directories.
// Skills read the plugin's docs from its cache and the user's config folder.
const CONFIG_DIR = path.join(HOME, '.config', 'svv-stack');
const MODELS_FILE = path.join(CONFIG_DIR, 'models.toml');
// The skills folders install filled, per harness, so the per-user agents can
// tell whether any install still uses them, wherever it is.
const INSTALLS_FILE = path.join(CONFIG_DIR, 'installs.json');
// The installer's copy is where a local install reads svv-stack from, and the
// plugin cache is where a marketplace install does.
const READ_DIRS = [STABLE, path.join(CLAUDE_HOME, 'plugins', 'cache', 'svv-stack'), CONFIG_DIR];
const PREFIX = 'svv-stack-';
const MARKER = '.svv-stack-owned';
const SHIPPED = ['bin', 'skills', 'agents', 'docs', 'licenses', 'plugin.json', '.claude-plugin', '.cursor-plugin', 'README.md', 'package.json'];
const HARNESSES = ['claude', 'codex', 'opencode'];

const USAGE = `Usage: svv-stack <command> [options]

Commands:
  install      Install or update svv-stack (default).
  uninstall    Remove what install created.
  status       Show what is installed.
  allow-reads  Let Claude Code read svv-stack's files without a prompt. Adds
               the plugin cache and ~/.config/svv-stack to
               permissions.additionalDirectories in ${CLAUDE_SETTINGS}.
  sync-agents  Regenerate the Codex and opencode agents, one per role and
               one per svv-stack agent, from ${MODELS_FILE}.
               Install runs it. Rerun it after you change that file.

Options:
  --harness <list>   Comma-separated: claude, codex, opencode, or all.
                     Default: the harnesses found on this machine.
  --scope <scope>    user (default), project, or local. For codex and opencode,
                     project and local both mean the current directory. Codex
                     and opencode agents always go in the user's config.
  --dry-run          Print what would change and change nothing.
  --allow-reads      With install: run allow-reads without asking.
  --purge            With uninstall: also delete ${STABLE}.
  -h, --help         Show this help.
`;

function parse(argv) {
  const o = { cmd: 'install', harness: null, scope: 'user', dryRun: false, purge: false, allowReads: false };
  const args = [...argv];
  if (args[0] && !args[0].startsWith('-')) o.cmd = args.shift();
  while (args.length) {
    const a = args.shift();
    if (a === '--harness') o.harness = args.shift();
    else if (a === '--scope') o.scope = args.shift();
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--purge') o.purge = true;
    else if (a === '--allow-reads') o.allowReads = true;
    else if (a === '-h' || a === '--help') o.cmd = 'help';
    else fail(`Unknown option: ${a}`);
  }
  if (!['install', 'uninstall', 'status', 'allow-reads', 'sync-agents', 'help'].includes(o.cmd)) fail(`Unknown command: ${o.cmd}`);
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
  if (!o.dryRun) recordInstall(harness, base, true);
}

function skillCount(harness, scope) {
  return ownedSkills(skillsDir(harness, scope));
}

function ownedSkills(base) {
  return fs.existsSync(base) ? fs.readdirSync(base).filter((x) => x.startsWith(PREFIX) && owned(path.join(base, x))).length : 0;
}

function readInstalls() {
  try {
    const v = JSON.parse(fs.readFileSync(INSTALLS_FILE, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function recordInstall(harness, base, add) {
  const installs = readInstalls();
  const dirs = new Set(Array.isArray(installs[harness]) ? installs[harness] : []);
  if (add) dirs.add(base);
  else dirs.delete(base);
  installs[harness] = [...dirs].sort();
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(INSTALLS_FILE, `${JSON.stringify(installs, null, 2)}\n`);
}

// The skills folders that still hold svv-stack's skills for a harness: the
// recorded installs, plus the user and current-project folders, which covers
// installs from before the record existed.
function installedDirs(harness) {
  const recorded = readInstalls()[harness];
  const dirs = new Set([...(Array.isArray(recorded) ? recorded : []), skillsDir(harness, 'user'), skillsDir(harness, 'project')]);
  return [...dirs].filter((d) => ownedSkills(d) > 0);
}

function sync(harnesses, o) {
  const native = harnesses.filter((h) => NATIVE.includes(h));
  if (native.length) syncAgents({ root: ROOT, home: HOME, harnesses: native, modelsFile: MODELS_FILE, dryRun: o.dryRun, transform });
}

// Without --harness, sync the harnesses that have svv-stack's skills anywhere,
// and remove the agents of a harness that no longer has any, so a stale agent
// never outlives a sync.
function syncTargets(o) {
  if (o.harness) return pickHarnesses(o.harness);
  for (const h of NATIVE) {
    if (installedDirs(h).length || !countAgents(h, HOME)) continue;
    console.log(`No ${h} install of svv-stack is left, so ${o.dryRun ? 'sync would remove' : 'sync removes'} its agents.`);
    removeAgents(h, HOME, o.dryRun);
  }
  return NATIVE.filter((h) => installedDirs(h).length);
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
  if (!o.dryRun) recordInstall(harness, base, false);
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
  editReadDirs(o, false);
}

// Returns the parsed settings, {} when the file is missing, or null when it
// can't be parsed, so a hand-edited file is never overwritten.
function readSettings() {
  if (!fs.existsSync(CLAUDE_SETTINGS)) return {};
  try {
    const s = JSON.parse(fs.readFileSync(CLAUDE_SETTINGS, 'utf8'));
    return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
  } catch {
    return null;
  }
}

// Adds READ_DIRS to permissions.additionalDirectories, or removes them.
function editReadDirs(o, add) {
  const settings = readSettings();
  if (!settings) {
    console.warn(`Skip ${CLAUDE_SETTINGS}: it isn't valid JSON. ${add ? 'Add' : 'Remove'} these in permissions.additionalDirectories by hand:\n  ${READ_DIRS.join('\n  ')}`);
    return;
  }
  const perms = settings.permissions && typeof settings.permissions === 'object' ? settings.permissions : {};
  const dirs = Array.isArray(perms.additionalDirectories) ? perms.additionalDirectories : [];
  const next = add ? [...dirs, ...READ_DIRS.filter((d) => !dirs.includes(d))] : dirs.filter((d) => !READ_DIRS.includes(d));
  const changed = add ? READ_DIRS.filter((d) => !dirs.includes(d)) : dirs.filter((d) => READ_DIRS.includes(d));
  if (!changed.length) {
    if (add) console.log(`Claude Code can already read svv-stack's files: ${CLAUDE_SETTINGS} lists them.`);
    return;
  }
  const verb = add ? (o.dryRun ? 'Would add' : 'Add') : o.dryRun ? 'Would remove' : 'Remove';
  console.log(`${verb} in permissions.additionalDirectories of ${CLAUDE_SETTINGS}:\n  ${changed.join('\n  ')}`);
  if (o.dryRun) return;
  if (next.length) perms.additionalDirectories = next;
  else delete perms.additionalDirectories;
  if (Object.keys(perms).length) settings.permissions = perms;
  else delete settings.permissions;
  fs.mkdirSync(CLAUDE_HOME, { recursive: true });
  const tmp = `${CLAUDE_SETTINGS}.svv-stack-tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`);
  fs.renameSync(tmp, CLAUDE_SETTINGS);
}

async function offerReadDirs(o) {
  if (o.allowReads) return editReadDirs(o, true);
  const settings = readSettings();
  const dirs = settings?.permissions?.additionalDirectories;
  if (Array.isArray(dirs) && READ_DIRS.every((d) => dirs.includes(d))) return;
  const hint = `Claude Code prompts before skills read files outside your working directories,\nincluding svv-stack's docs and models file. To allow those reads, run:\n  npx @viktorsomogyi/svv-stack allow-reads`;
  if (o.dryRun || !process.stdin.isTTY) return console.log(`\n${hint}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nLet Claude Code read svv-stack's files without a prompt? This adds\n  ${READ_DIRS.join('\n  ')}\nto permissions.additionalDirectories in ${CLAUDE_SETTINGS}. [y/N] `);
  rl.close();
  if (/^y(es)?$/i.test(answer.trim())) editReadDirs(o, true);
  else console.log('Left the settings as they are. Run allow-reads later to change that.');
}

function status(harnesses, o) {
  console.log(`Copy: ${owned(STABLE) ? `${STABLE} (${fs.readFileSync(path.join(STABLE, MARKER), 'utf8').trim()})` : 'none'}`);
  for (const h of harnesses) {
    if (h === 'claude') {
      const r = onPath('claude') ? spawnSync('claude', ['plugin', 'list'], { encoding: 'utf8' }) : null;
      const dirs = readSettings()?.permissions?.additionalDirectories;
      const reads = Array.isArray(dirs) && READ_DIRS.every((d) => dirs.includes(d)) ? 'allowed' : 'not allowed (run allow-reads)';
      console.log(`claude: ${r && r.stdout.includes('svv-stack') ? 'installed' : 'not installed'}, reads ${reads}`);
    } else {
      console.log(`${h}: ${skillCount(h, o.scope)} skills in ${skillsDir(h, o.scope)}, ${countAgents(h, HOME)} agents`);
    }
  }
}

const o = parse(process.argv.slice(2));
if (o.cmd === 'help') {
  console.log(USAGE);
} else if (o.cmd === 'allow-reads') {
  editReadDirs(o, true);
} else if (o.cmd === 'sync-agents') {
  const targets = syncTargets(o);
  if (targets.some((h) => NATIVE.includes(h))) sync(targets, o);
  else console.log('No Codex or opencode install of svv-stack found, so there are no agents to sync. Claude Code and Cursor need none.');
} else {
  const harnesses = pickHarnesses(o.harness);
  if (o.cmd === 'status') status(harnesses, o);
  else if (o.cmd === 'install') {
    installStable(o);
    for (const h of harnesses) h === 'claude' ? installClaude(o) : installSkills(h, o);
    sync(harnesses, o);
    if (harnesses.includes('claude')) await offerReadDirs(o);
    console.log(`\nDone. Run ${harnesses.includes('claude') ? 'svv-stack:setup' : 'the svv-stack-setup skill'} once to write the models file.`);
  } else {
    for (const h of harnesses) h === 'claude' ? removeClaude(o) : removeSkills(h, o);
    // Agents are per user, so keep them while any other install still has skills.
    for (const h of harnesses.filter((x) => NATIVE.includes(x))) {
      const others = installedDirs(h).filter((d) => d !== skillsDir(h, o.scope));
      if (others.length) console.log(`Keep the ${h} agents: svv-stack's skills are still in ${others.join(', ')}.`);
      else removeAgents(h, HOME, o.dryRun);
    }
    if (o.purge && !o.dryRun) fs.rmSync(STABLE, { recursive: true, force: true });
    else if (o.purge) console.log(`Would remove ${STABLE}`);
  }
}
