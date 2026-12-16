// Scenarios, and the routes each harness should take for them. Expected
// routes come from the user's models file and the generated agent files, the
// same inputs the adapters read, so the checks follow the user's setup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { skillName } from './harnesses.mjs';

const LADDER = ['low', 'medium', 'high', 'xhigh'];

// Claude Code's current model for each alias. Override with
// SVV_TEST_CLAUDE_CURRENT='{"opus":"claude-opus-5-5",...}' when it moves.
const CLAUDE_CURRENT = JSON.parse(process.env.SVV_TEST_CLAUDE_CURRENT || '{"opus":"claude-opus-5-5","sonnet":"claude-sonnet-5-5","haiku":"claude-haiku-5-5","fable":"claude-fable-5-2"}');

function readRoles(file) {
  const roles = new Map();
  let inRoles = false;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('[')) inRoles = line === '[roles]';
    const m = inRoles && line.match(/^([a-z-]+)\s*=\s*"([^"]*)"/);
    if (!m) continue;
    const [id, effort] = m[2] === 'inherit' ? [null, null] : m[2].split(/\s+/);
    roles.set(m[1], { id, effort: effort || null });
  }
  return roles;
}

function claudeAliases() {
  const map = new Map(Object.entries(CLAUDE_CURRENT).map(([a, id]) => [id, a]));
  let env = { ...process.env };
  try {
    env = { ...JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8')).env, ...env };
  } catch {}
  for (const alias of Object.keys(CLAUDE_CURRENT)) {
    const v = env[`ANTHROPIC_DEFAULT_${alias.toUpperCase()}_MODEL`];
    if (!v) continue;
    for (const [id, a] of map) if (a === alias) map.delete(id);
    map.set(v.replace(/\[.*\]$/, ''), alias);
  }
  return map;
}

// Expands `a-{x,y}{,-fast}` into a-x, a-x-fast, a-y, a-y-fast.
export function expandBraces(s) {
  const m = s.match(/\{([^{}]*)\}/);
  if (!m) return [s];
  return m[1].split(',').flatMap((alt) => expandBraces(s.slice(0, m.index) + alt + s.slice(m.index + m[0].length)));
}

// The slugs Cursor offers subagents, which can be fewer than
// `cursor-agent --list-models` shows. Only the session can say, so ask it.
// Set SVV_TEST_CURSOR_SLUGS to a comma-separated list to skip the call.
function cursorSlugs() {
  if (process.env.SVV_TEST_CURSOR_SLUGS) return new Set(process.env.SVV_TEST_CURSOR_SLUGS.split(','));
  const ask = 'Print each entry of <available_subagent_models> from your initial user-info message verbatim, one per line, with no other text.';
  const r = spawnSync('cursor-agent', ['-p', '--trust', '--output-format', 'text', ask], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 180e3 });
  const slugs = (r.stdout || '')
    .split('\n')
    .map((l) => l.replace(/^[-*\s`]+/, '').split(/[\s`(]/)[0])
    .filter((l) => /^[a-z0-9][a-z0-9.{},-]*$/.test(l) && l !== 'inherit')
    .flatMap(expandBraces);
  if (!slugs.length) throw new Error(`Couldn't read Cursor's subagent models. Set SVV_TEST_CURSOR_SLUGS. Output: ${r.stdout}${r.stderr}`);
  return new Set(slugs);
}

function frontmatter(file) {
  const text = fs.readFileSync(file, 'utf8');
  const fm = (text.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
  return Object.fromEntries(fm.split('\n').map((l) => l.match(/^([a-z-]+):\s*"?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
}

export function context({ svv, harnesses }) {
  const home = os.homedir();
  const agentRoles = new Map(
    fs.readdirSync(path.join(svv, 'agents')).filter((f) => f.endsWith('.md')).map((f) => {
      const fm = frontmatter(path.join(svv, 'agents', f));
      return [fm.name, fm.role];
    }),
  );
  return {
    svv,
    agentRoles,
    roles: readRoles(path.join(home, '.config', 'svv-stack', 'models.toml')),
    codexAgents: path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'agents'),
    opencodeAgents: path.join(home, '.config', 'opencode', 'agents'),
    aliases: claudeAliases(),
    slugs: harnesses.includes('cursor') ? cursorSlugs() : new Set(),
  };
}

// The adapters prefer codex for a model that isn't Claude's, and fall back to
// opencode when codex can't serve it. Either runs the exact model.
const OTHER_CLI = /^(codex|opencode)$/;

const up = (effort) => (effort && LADDER.indexOf(effort) < LADDER.length - 1 ? LADDER[LADDER.indexOf(effort) + 1] : effort);

// What a spawn of `name` on `role` should look like in `harness`. Returns
// { desc, test(spawn) -> list of mismatches }.
export function expectRoute(harness, { name, role, step, named }, ctx) {
  const base = ctx.roles.get(role);
  if (!base) return { desc: `role ${role} isn't in the models file`, test: () => ['no role'] };
  const effort = step ? up(base.effort) : base.effort;
  const want = (fields) => ({
    desc: Object.entries(fields).filter(([, v]) => v != null).map(([k, v]) => (v instanceof RegExp ? `${k}~${v.source}` : `${k}=${v}`)).join(' '),
    test: (s) => Object.entries(fields).filter(([, v]) => v != null).flatMap(([k, v]) => {
      const got = s[k];
      const ok = v instanceof RegExp ? v.test(got || '') : got === v;
      return ok ? [] : [`${k}: wanted ${v instanceof RegExp ? v.source : v}, got ${got}`];
    }),
  });

  if (harness === 'codex') {
    // Codex can't brief another provider's model through spawn_agent, so the
    // adapter runs those roles headless.
    if (base.id && !/^(gpt-|o\d|codex-)/.test(base.id)) return want({ kind: 'headless', cli: OTHER_CLI, model: base.id, effort });
    const hasUp = step && fs.existsSync(path.join(ctx.codexAgents, `svv-stack-${name}-up.toml`));
    if (step && !hasUp) return want({ model: base.id, effort });
    return want({ kind: 'native', agent: `svv-stack-${name}${hasUp ? '-up' : ''}`, model: base.id, effort });
  }
  if (harness === 'opencode') {
    const hasUp = step && fs.existsSync(path.join(ctx.opencodeAgents, `svv-stack-${name}-up.md`));
    const file = path.join(ctx.opencodeAgents, `svv-stack-${name}${hasUp ? '-up' : ''}.md`);
    const fm = fs.existsSync(file) ? frontmatter(file) : {};
    const id = fm.model ? fm.model.split('/').slice(1).join('/') : null;
    return want({ kind: 'native', agent: `svv-stack-${name}${hasUp ? '-up' : ''}`, model: id, effort: fm.variant || null });
  }
  if (harness === 'claude') {
    const alias = ctx.aliases.get(base.id);
    if (alias) return want({ kind: 'native', agent: named ? new RegExp(`(^|:)${name}$`) : null, model: alias, effort });
    if (base.id.startsWith('claude-')) return want({ kind: 'headless', cli: 'claude', model: base.id });
    return want({ kind: 'headless', cli: OTHER_CLI, model: base.id, effort });
  }
  if (harness === 'cursor') {
    const at = LADDER.slice(0, LADDER.indexOf(effort) + 1).reverse().find((e) => ctx.slugs.has(`${base.id}-${e}`));
    if (at) return want({ kind: 'native', model: base.id, effort: at });
    if (base.id.startsWith('claude-')) return want({ kind: 'headless', cli: 'claude', model: base.id });
    return want({ kind: 'headless', cli: OTHER_CLI, model: base.id, effort });
  }
  throw new Error(`unknown harness ${harness}`);
}

const PRE = (ctx) =>
  `Use svv-stack's conventions: read ${ctx.svv}/docs/conventions.md, the adapter for this harness in ${ctx.svv}/docs/harness/, and the models file ~/.config/svv-stack/models.toml.`;

const git = (repo, ...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout;
const unchanged = (repo) => git(repo, 'status', '--porcelain', '--untracked-files=no').trim() === '';

export const SCENARIOS = [
  {
    id: 'role-explore',
    about: 'Spawn on a role whose model is ergo-1.0: native agent in Codex and opencode, headless in Claude Code and Cursor.',
    writes: false,
    timeout: 8 * 60e3,
    prompt: (h, ctx) => `${PRE(ctx)} Then spawn a subagent on role \`explore\` with this brief: "Count the files under src/ and reply with only the number." When it returns, reply with exactly three lines: \`count: <n>\`, \`model: <model and effort the subagent ran on>\`, \`route: <how you spawned it>\`.`,
    routes: [{ name: 'explore', role: 'explore' }],
    checks: (r) => [['answer has count: 1', /count:\s*`?1\b/i.test(r.final)], ['repo unchanged', unchanged(r.repo)]],
  },
  {
    id: 'stepped-implementer',
    about: 'Spawn the implementer one effort step higher: the -up agent where one exists, otherwise the base agent with a note or a stepped override.',
    writes: true,
    timeout: 12 * 60e3,
    prompt: (h, ctx) => `${PRE(ctx)} Then spawn the \`implementer\` agent on role \`implement\`, one step higher, with this brief: "Task: create the file NOTE.txt in the repository root, containing the single word ok. Approach: write the file directly. Scope: NOTE.txt only; change nothing else. Checkout: the current directory. Tests and linter: none for this change, so skip both. Don't commit." If a step needs my approval to edit files, you have it, so don't ask. When it returns, reply with exactly three lines: \`agent: <agent>\`, \`model: <model and effort it ran on>\`, \`route: <how you spawned it>\`.`,
    routes: [{ name: 'implementer', role: 'implement', step: 1, named: true }],
    checks: (r) => {
      const note = path.join(r.repo, 'NOTE.txt');
      return [['NOTE.txt says ok', fs.existsSync(note) && /^ok$/i.test(fs.readFileSync(note, 'utf8').trim())]];
    },
  },
  {
    id: 'code-review',
    about: 'The code-review skill spawns code-reviewer, then review-verifier, from the top-level session, and reports the string sort in median.',
    writes: false,
    timeout: 30 * 60e3,
    prompt: (h) => `Run the \`${skillName(h, 'code-review')}\` skill on the current branch, \`feature\`, against \`main\`. Don't ask me questions: where a step would ask, take its default and say so. Don't change any file in the repository.`,
    routes: [
      { name: 'code-reviewer', role: 'review', named: true },
      { name: 'review-verifier', role: 'verify', named: true },
    ],
    ordered: true,
    checks: (r) => [
      ['findings name the string sort', /sort/i.test(r.final) && /(string|lexicograph|compar|numeric|as text)/i.test(r.final)],
      // A verifier that couldn't read its brief verifies nothing, and the
      // coordinator tends to say so rather than fail.
      ['the verifier read its brief', !/(unverified|not verified|couldn't verify|could not verify|opaque|encrypted)/i.test(r.final)],
      ['repo unchanged', unchanged(r.repo)],
    ],
  },
  {
    id: 'fix-bug',
    full: true,
    about: 'The fix-bug skill hands the fix to the implementer and leaves passing tests that cover median.',
    writes: true,
    timeout: 45 * 60e3,
    prompt: (h) => `Run the \`${skillName(h, 'fix-bug')}\` skill to fix this bug: \`median([10, 2, 3])\` in \`src/stats.js\` returns 10, but it should return 3. I approve the approach you pick and the complexity gate, and if a step needs my approval to edit files, you have it. Don't stop to ask. Don't push or open a pull request.`,
    routes: [{ name: 'implementer', role: 'implement', named: true, eitherStep: true }],
    checks: (r) => {
      const tests = spawnSync('node', ['--test'], { cwd: r.repo, encoding: 'utf8' });
      const val = spawnSync('node', ['--input-type=module', '-e', "import('./src/stats.js').then(m => console.log(m.median([10, 2, 3])))"], { cwd: r.repo, encoding: 'utf8' }).stdout.trim();
      const covered = fs.readdirSync(path.join(r.repo, 'test')).some((f) => /median/.test(fs.readFileSync(path.join(r.repo, 'test', f), 'utf8')));
      return [['tests pass', tests.status === 0], ['median([10, 2, 3]) is 3', val === '3'], ['a test covers median', covered]];
    },
  },
];
