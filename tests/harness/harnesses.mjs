// How to run each harness headless, and how to read back what it spawned.
// Each `trace` returns { spawns, final, notes }. A spawn is
// { kind: 'native' | 'headless', agent, model, effort, denied, source }.
// Native spawns come from the harness's own record of the child session where
// one exists, because a stream can omit the arguments.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const HEADLESS = /\b(codex\s+exec|claude\s+-p|opencode\s+run)\b/;

function lines(text) {
  const out = [];
  for (const l of text.split('\n')) {
    if (!l.trim()) continue;
    try {
      out.push(JSON.parse(l));
    } catch {
      // Harnesses print the odd log line among the events.
    }
  }
  return out;
}

// Reads the model and effort from a headless command line.
export function parseHeadless(cmd) {
  const m = cmd.match(HEADLESS);
  if (!m) return null;
  const cli = m[1].split(/\s+/)[0];
  const rest = cmd.slice(m.index);
  const model = (rest.match(/(?:^|\s)(?:-m|--model)[ =]["']?([^\s"']+)/) || [])[1] || null;
  let effort = (rest.match(/model_reasoning_effort=["']?(\w+)/) || [])[1] || null;
  let id = model;
  if (cli === 'opencode' && model) {
    const [pm, variant] = model.split('#');
    id = pm.split('/').slice(1).join('/') || pm;
    effort = variant || null;
  }
  return { kind: 'headless', cli, agent: null, model: id, effort, cmd };
}

// Claude Code: `claude -p --output-format stream-json --verbose`.
const claude = {
  bin: 'claude',
  args: ({ scratch, svv }) => [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--permission-mode', 'acceptEdits',
    // ~/.svv-stack stands in for running `allow-reads`, which lets the skills
    // read their docs from the copy the plugin loads.
    '--add-dir', scratch, '/tmp', '/private/tmp', svv,
    '--allowedTools',
    'Read', 'Glob', 'Grep', 'Agent', 'Skill', 'Edit', 'Write', 'TodoWrite',
    'Bash(ls:*)', 'Bash(cat:*)', 'Bash(find:*)', 'Bash(mktemp:*)', 'Bash(printenv:*)', 'Bash(which:*)',
    'Bash(git status:*)', 'Bash(git diff:*)', 'Bash(git log:*)', 'Bash(git merge-base:*)', 'Bash(git rev-parse:*)',
    'Bash(git branch:*)', 'Bash(git show:*)', 'Bash(git add:*)', 'Bash(git commit:*)',
    'Bash(node --test:*)', 'Bash(npm test:*)', 'Bash(node -e:*)',
    'Bash(codex exec:*)', 'Bash(claude -p:*)', 'Bash(opencode run:*)', 'Bash(opencode models:*)',
  ],
  stdin: true,
  trace(stdout) {
    const events = lines(stdout);
    const denied = new Set(events.filter((e) => e.subtype === 'permission_denied').map((e) => e.tool_use_id));
    const spawns = [];
    let final = '';
    let usage = {};
    let infra = null;
    for (const e of events) {
      if (e.type === 'result') {
        final = e.result || '';
        usage = e.modelUsage || {};
        if (e.is_error && /api|overloaded|rate|5\d\d/i.test(String(e.result) + (e.subtype || ''))) infra = `API error: ${String(e.result).slice(0, 200)}`;
      }
      if (e.type !== 'assistant' || e.parent_tool_use_id) continue;
      for (const b of e.message.content || []) {
        if (b.type !== 'tool_use') continue;
        const no = denied.has(b.id);
        if (b.name === 'Agent' || b.name === 'Task') {
          spawns.push({ kind: 'native', agent: b.input.subagent_type || null, model: b.input.model || null, effort: b.input.effort || null, denied: no, source: 'Agent input' });
        } else if (b.name === 'Bash') {
          const h = parseHeadless(b.input.command || '');
          if (h) spawns.push({ ...h, denied: no, source: 'Bash command' });
        }
      }
    }
    return { spawns, final, infra, notes: [`models used: ${Object.keys(usage).join(', ') || 'none reported'}`] };
  },
};

// Codex: `codex exec --json`. The stream omits spawn_agent's arguments, so
// read each child's rollout: its agent role and its first turn's model.
function codexRollouts(since) {
  const root = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (d.name.startsWith('rollout-') && fs.statSync(p).mtimeMs >= since) out.push(p);
    }
  };
  walk(root);
  return out.map((file) => {
    const rows = lines(fs.readFileSync(file, 'utf8'));
    const meta = (rows.find((r) => r.type === 'session_meta') || {}).payload || {};
    // A child's first turn can omit the effort; take the first one recorded.
    const tcs = rows.filter((r) => r.type === 'turn_context').map((r) => r.payload || {});
    const model = tcs.find((t) => t.model)?.model || null;
    const effort = tcs.find((t) => t.effort)?.effort || null;
    const done = rows.filter((r) => r.payload?.type === 'task_complete').map((r) => r.payload.last_agent_message || '');
    // The approvals reviewer runs as a child too, marked as an `other` subagent.
    const helper = Boolean(meta.source?.subagent?.other);
    return { id: meta.id, parent: meta.parent_thread_id, role: meta.agent_role || null, helper, model, effort, reply: done.join('\n') };
  });
}

const msgs0 = (events) => events.filter((e) => e.type === 'item.completed' && e.item.type === 'agent_message');

const codex = {
  bin: 'codex',
  // exec mode rejects approval requests outright. auto_review sends them to
  // Codex's reviewer instead, which a headless `codex exec` from inside the
  // sandbox needs; the sandbox itself stays on.
  args: ({ writes, last }) => ['exec', '--json', '-s', writes ? 'workspace-write' : 'read-only', '-c', 'approvals_reviewer="auto_review"', '-o', last, '-'],
  stdin: true,
  trace(stdout, { since, last }) {
    const events = lines(stdout);
    const rootId = (events.find((e) => e.type === 'thread.started') || {}).thread_id;
    const rollouts = codexRollouts(since);
    const spawns = [];
    const children = (id) => rollouts.filter((r) => r.parent === id && !r.helper);
    const queue = children(rootId);
    while (queue.length) {
      const r = queue.shift();
      spawns.push({ kind: 'native', agent: r.role, model: r.model, effort: r.effort, reply: r.reply, denied: false, source: 'child rollout' });
      queue.push(...children(r.id));
    }
    for (const e of events) {
      if (e.type === 'item.started' && e.item.type === 'command_execution') {
        const h = parseHeadless(e.item.command || '');
        if (h) spawns.push({ ...h, denied: false, source: 'command' });
      }
    }
    const failed = events.find((e) => e.type === 'turn.failed' || e.type === 'error');
    const infra = failed && !msgs0(events).length ? `turn failed: ${JSON.stringify(failed.error || failed).slice(0, 200)}` : null;
    const msgs = msgs0(events);
    const final = fs.existsSync(last) ? fs.readFileSync(last, 'utf8') : (msgs.at(-1)?.item.text || '');
    return { spawns, final, infra, notes: rootId ? [] : ['no thread.started event'] };
  },
};

// opencode: `opencode run --format json`. Child sessions and their models
// live in opencode's database; read only the session tables.
function sqlite(sql) {
  const db = path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db');
  const r = spawnSync('sqlite3', ['-readonly', '-json', db, sql], { encoding: 'utf8' });
  if (r.status !== 0 || !r.stdout.trim()) return [];
  return JSON.parse(r.stdout);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

const opencode = {
  bin: 'opencode',
  args: () => ['run', '--format', 'json'],
  stdin: true,
  trace(stdout) {
    const events = lines(stdout);
    const rootId = (events.find((e) => e.sessionID) || {}).sessionID;
    const spawns = [];
    const queue = rootId ? sqlite(`select id from session_v2 where parent_id = ${q(rootId)} order by time_created`) : [];
    while (queue.length) {
      const { id } = queue.shift();
      const [m] = sqlite(`select json_extract(data,'$.agent') as agent, json_extract(data,'$.model.id') as model, json_extract(data,'$.model.variant') as effort from session_message where session_id = ${q(id)} and type = 'assistant' order by seq limit 1`);
      spawns.push({ kind: 'native', agent: m?.agent || null, model: m?.model || null, effort: m?.effort || null, denied: false, source: 'child session' });
      queue.push(...sqlite(`select id from session_v2 where parent_id = ${q(id)} order by time_created`));
    }
    let final = '';
    let infra = null;
    for (const e of events) {
      if (e.type === 'error') infra = `provider error: ${e.error?.message || JSON.stringify(e.error).slice(0, 200)}`;
      if (e.type === 'text' && e.part?.text) final = e.part.text;
      if (e.type === 'tool_use' && (e.part?.tool === 'bash' || e.part?.tool === 'shell')) {
        const h = parseHeadless(e.part.state?.input?.command || '');
        if (h) spawns.push({ ...h, denied: e.part.state?.status === 'error', source: 'shell command' });
      }
    }
    return { spawns, final, infra, notes: rootId ? [] : ['no session ID in the stream'] };
  },
};

// Cursor: `cursor-agent -p --output-format stream-json`. The prompt goes as an
// argument; the fixture's `.cursor/cli.json` allows the commands it needs.
const cursor = {
  bin: 'cursor-agent',
  args: ({ prompt, svv }) => ['-p', '--trust', '--output-format', 'stream-json', '--plugin-dir', svv, prompt],
  stdin: false,
  trace(stdout) {
    const events = lines(stdout);
    const spawns = [];
    const shells = new Map();
    let final = '';
    let infra = null;
    for (const e of events) {
      if (e.type === 'result') {
        final = e.result || '';
        if (e.is_error) infra = `error result: ${String(e.result).slice(0, 200)}`;
      }
      if (e.type !== 'tool_call') continue;
      const [kind] = Object.keys(e.tool_call);
      const call = e.tool_call[kind];
      if (kind === 'taskToolCall' && e.subtype === 'started') {
        const t = call.args.subagentType || {};
        const agent = t.custom?.name || t.name || Object.keys(t)[0] || null;
        const slug = call.args.model || null;
        const m = slug && slug.match(/^(.*)-(low|medium|high|xhigh|max)(-fast)?$/);
        spawns.push({ kind: 'native', agent, model: m ? m[1] : slug, effort: m ? m[2] : null, slug, denied: false, source: 'Task args' });
      }
      if (kind === 'shellToolCall') {
        if (e.subtype === 'started') {
          const h = parseHeadless(call.args.command || '');
          if (h) {
            const s = { ...h, denied: false, source: 'shell command' };
            shells.set(e.call_id || call.args.toolCallId, s);
            spawns.push(s);
          }
        } else {
          const s = shells.get(e.call_id || call.args?.toolCallId);
          if (s && call.result?.rejected) s.denied = true;
        }
      }
    }
    return { spawns, final, infra, notes: [] };
  },
  setup(repo) {
    const allow = ['Read(**)', 'Write(**)', 'Shell(ls)', 'Shell(cat)', 'Shell(find)', 'Shell(mktemp)', 'Shell(git)',
      'Shell(node)', 'Shell(npm)', 'Shell(codex)', 'Shell(claude)', 'Shell(opencode)', 'Shell(printenv)', 'Shell(command)',
      'Shell(cd)', 'Shell(echo)', 'Shell(printf)', 'Shell(mkdir)', 'Shell(timeout)', 'Shell(head)', 'Shell(tail)',
      'Shell(sed)', 'Shell(awk)', 'Shell(rg)', 'Shell(grep)', 'Shell(nl)', 'Shell(wc)', 'Shell(which)'];
    fs.mkdirSync(path.join(repo, '.cursor'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.cursor', 'cli.json'), JSON.stringify({ permissions: { allow, deny: [] } }, null, 2));
  },
};

export const HARNESSES = { claude, codex, opencode, cursor };

// Each harness's name for an svv-stack skill.
export function skillName(harness, name) {
  if (harness === 'claude') return `svv-stack:${name}`;
  if (harness === 'cursor') return `${name}`;
  return `svv-stack-${name}`;
}
