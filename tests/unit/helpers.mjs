// Black-box harness for the installer: each env gets a fresh HOME, a fake
// `opencode` on PATH, and runs bin/install.mjs as a child process.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const INSTALL = path.join(REPO, 'bin', 'install.mjs');
const TMP_BASE = '/Users/viktor.somogyi-vass/.claude/jobs/130c8157/tmp/unit';

export const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

export function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split('\n')) {
    const f = line.match(/^([a-z-]+):\s*(.*)$/);
    if (f) out[f[1]] = f[2].trim();
  }
  return out;
}

export function repoRoles() {
  const text = read(REPO, 'docs', 'models.md');
  return [...text.matchAll(/^\| `([a-z-]+)` \| (.+?) \| (read-only|edits) \| `([^`]+)` \|$/gm)].map((m) => m[1]);
}

export function repoAgents() {
  const dir = path.join(REPO, 'agents');
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => ({ file: n, ...frontmatter(read(dir, n)) }));
}

export function makeEnv() {
  fs.mkdirSync(TMP_BASE, { recursive: true });
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(TMP_BASE, 't-')));
  const home = path.join(tmp, 'home');
  const bin = path.join(tmp, 'bin');
  const listFile = path.join(tmp, 'models.json');
  fs.mkdirSync(home);
  fs.mkdirSync(bin);
  const fake = path.join(bin, 'opencode');
  fs.writeFileSync(
    fake,
    '#!/bin/sh\nif [ "$1" = api ] && [ "$2" = model.list ]; then cat "$FAKE_OPENCODE_LIST"; exit 0; fi\nexit 1\n',
  );
  fs.chmodSync(fake, 0o755);
  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    HOME: home,
    SVV_STACK_HOME: path.join(home, '.svv-stack'),
    FAKE_OPENCODE_LIST: listFile,
    LANG: 'C',
  };
  const e = {
    tmp,
    home,
    env,
    opencodeAgents: path.join(home, '.config', 'opencode', 'agents'),
    codexAgents: path.join(home, '.codex', 'agents'),
    installs: path.join(home, '.config', 'svv-stack', 'installs.json'),
    list(models) {
      fs.writeFileSync(listFile, typeof models === 'string' ? models : JSON.stringify({ data: models }));
    },
    opencodeJson(obj) {
      fs.mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true });
      fs.writeFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(obj));
    },
    modelsToml(roles) {
      fs.mkdirSync(path.join(home, '.config', 'svv-stack'), { recursive: true });
      const body = Object.entries(roles).map(([k, v]) => `${k} = "${v}"`).join('\n');
      fs.writeFileSync(path.join(home, '.config', 'svv-stack', 'models.toml'), `[roles]\n${body}\n`);
    },
    mkdir(name) {
      const d = path.join(tmp, name);
      fs.mkdirSync(d, { recursive: true });
      return d;
    },
    run(args, { cwd = tmp, env: extra = {} } = {}) {
      const r = spawnSync('node', [INSTALL, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8', timeout: 90000 });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr };
    },
    ls(dir) {
      return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
    },
    cleanup() {
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
  return e;
}

// A models list entry.
export const model = (providerID, id, variants = ['low', 'medium', 'high']) => ({ id, providerID, variants: variants.map((v) => ({ id: v })) });

export function onRealPath(bin) {
  return spawnSync(bin, ['--version'], { stdio: 'ignore' }).status === 0;
}
