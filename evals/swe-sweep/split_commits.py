"""Rebuild per-commit patches for an eval trial from its session logs.

Usage: python3 -I split_commits.py <trial-dir> <out-dir> [subjects-file]

Neither the svv nor the vanilla run saved per-commit patches, only the combined
model.patch. This attributes every file diff in model.patch to the commits that
wrote it:

- A write is an edit-tool call on the file, or a shell command that writes to
  its path: a redirect, tee, sed -i, perl -pi, a Python write naming the path,
  or a patch header naming it. Mentioning a file isn't a write.
- A subagent whose brief names exactly one HV number owns its writes.
- Writes in the main session, or in a subagent that names no HV number, belong
  to the first commit or amend after them. An amend without an HV number
  belongs to the commit before it.
- A file written for several commits is listed under each, marked shared, with
  its combined final diff. A shared file is narrowed to the commits whose
  subject names its class, when any do.
"""
import bisect
import collections
import glob
import json
import os
import re
import sys

trial, out = sys.argv[1], sys.argv[2]
subject_file = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(out, exist_ok=True)
patch = open(f'{trial}/artifacts/logs/artifacts/model.patch', errors='replace').read()

file_diffs = collections.OrderedDict()
for chunk in re.split(r'(?m)^(?=diff --git )', patch):
    m = re.match(r'diff --git a/(\S+) b/(\S+)', chunk)
    if m:
        file_diffs[m.group(2)] = chunk


def suffixes(p):
    parts = p.split('/')
    return {p, '/'.join(parts[-2:])}


def writes(cmd, p):
    for s in suffixes(p):
        e = re.escape(s)
        if re.search(rf'>>?\s*["\']?[^\s"\'|;&]*{e}', cmd):
            return True
        if re.search(rf'\btee\s+(-a\s+)?["\']?[^\s"\']*{e}', cmd):
            return True
        if re.search(rf'\b(sed|perl)\s+-[a-z]*[ip][^|;&]*{e}', cmd):
            return True
        if re.search(rf'\+\+\+ b/[^\n]*{e}', cmd):
            return True
        if 'python' in cmd and s in cmd and re.search(r"write_text|\.write\(|open\([^)]*['\"]w", cmd):
            return True
    return False


COMMIT = re.compile(r'\bgit\b[^|;&\n]*\bcommit\b')
events = []                                  # (ts, kind, hv)
timed = collections.defaultdict(list)        # path -> [ts] of untagged writes
loose = collections.defaultdict(list)        # path -> [ts] of commands that name it with a write marker
loose_tagged = collections.defaultdict(set)  # path -> {hv} for the same, in single-HV subagents
LOOSE = re.compile(r"<<|\s>>?\s*\S|sed -i|perl -|python|tee |\bapply\b", re.I)
by_base = collections.defaultdict(list)
for _p in file_diffs:
    by_base[os.path.basename(_p)].append(_p)
tagged = collections.defaultdict(set)        # path -> {hv} from single-HV subagents
subjects = {}

for f in glob.glob(f'{trial}/agent/sessions/projects/**/*.jsonl', recursive=True):
    is_sub = '/subagents/' in f
    tag, first_user = None, True
    for line in open(f, errors='replace'):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if is_sub and first_user and e.get('type') == 'user':
            c = e['message'].get('content')
            text = c if isinstance(c, str) else ' '.join(
                b.get('text', '') for b in c if isinstance(b, dict))
            hvs = set(re.findall(r'\bHV-(\d+)\b', text))
            tag = int(hvs.pop()) if len(hvs) == 1 else None
            first_user = False
            continue
        if e.get('type') != 'assistant':
            continue
        ts = e.get('timestamp', '')
        for b in e['message'].get('content', []):
            if b.get('type') != 'tool_use':
                continue
            name, inp = b['name'], b.get('input', {})
            hit = []
            if name in ('Edit', 'Write', 'MultiEdit', 'NotebookEdit'):
                fp = inp.get('file_path', '')
                hit = [p for p in file_diffs if fp.endswith('/' + p) or fp == p]
            elif name == 'Bash':
                cmd = inp.get('command', '')
                if not is_sub and COMMIT.search(cmd):
                    ids = []
                    for h in re.findall(r'HV-(\d+)', cmd):
                        if int(h) not in ids:
                            ids.append(int(h))
                    for m in re.finditer(r'HV-(\d+):\s*([^"\'\n]{5,160})', cmd):
                        subjects.setdefault(int(m.group(1)), m.group(2).strip())
                    if '--amend' in cmd and not ids:
                        events.append((ts, 'amend', None))
                    for k, h in enumerate(ids):
                        events.append((ts + f'#{k:03d}', 'commit', h))
                named = [p for b, ps in by_base.items() if b in cmd for p in ps]
                hit = [p for p in named if writes(cmd, p)]
                if LOOSE.search(cmd):
                    for p in named:
                        if p not in hit:
                            if is_sub and tag is not None:
                                loose_tagged[p].add(tag)
                            else:
                                loose[p].append(ts)
            for p in hit:
                if is_sub and tag is not None:
                    tagged[p].add(tag)
                else:
                    timed[p].append(ts)

if subject_file:
    for line in open(subject_file):
        m = re.match(r'\s*HV-(\d+)\s*\|?:?\s*(.*)', line)
        if m:
            subjects[int(m.group(1))] = m.group(2).strip()

events.sort()
resolved, last = [], None
for ts, kind, hv in events:
    if kind == 'commit':
        last = hv
        resolved.append((ts, hv))
    elif last is not None:
        resolved.append((ts, last))
ev_ts = [t for t, _ in resolved]

def next_commits(tss):
    found = set()
    for t in tss:
        i = bisect.bisect_left(ev_ts, t)
        if i < len(resolved):
            found.add(resolved[i][1])
    return found


owners = collections.defaultdict(set)
tier = {}
for p in file_diffs:
    owners[p] = tagged[p] | next_commits(timed[p])
    tier[p] = 'write'
    if not owners[p]:
        owners[p] = loose_tagged[p] or next_commits(loose[p])
        tier[p] = 'mention'


def class_key(path):
    base = os.path.basename(path).rsplit('.', 1)[0]
    return re.sub(r'(_test|Test|Tests)$', '', base)


# One command that made several commits sends all its files to the first; split
# such groups by the class each commit's subject names.
group = collections.defaultdict(list)
for t, hv in resolved:
    group[t.split('#')[0]].append(hv)
member = {}
for g in group.values():
    if len(g) > 1:
        for hv in g:
            member[hv] = g
for p in file_diffs:
    cands = set(owners[p])
    for hv in list(cands):
        cands |= set(member.get(hv, []))
    if len(cands) > len(owners[p]):
        key = class_key(p)
        named = {hv for hv in cands if key and key in subjects.get(hv, '')}
        if named:
            owners[p] = named

for p in file_diffs:
    if len(owners[p]) > 1:
        key = class_key(p)
        named = {hv for hv in owners[p] if key and key in subjects.get(hv, '')}
        if named:
            owners[p] = named

# A commit still without files gets the files whose changed lines contain a
# distinctive identifier from its subject, such as a class or function name.
have = collections.Counter(hv for p in file_diffs for hv in owners[p])
for hv in sorted(set(h for _, h in resolved) | set(subjects)):
    if have[hv] or 'Revert' in subjects.get(hv, ''):
        continue
    idents = re.findall(r'\b[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*\b|\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b',
                        subjects.get(hv, ''))
    for p, d in file_diffs.items():
        changed = '\n'.join(l for l in d.splitlines() if l[:1] in '+-' and l[:3] not in ('+++', '---'))
        if any(i == class_key(p) or i in changed for i in idents):
            owners[p].add(hv)
            tier.setdefault(p, 'identifier')

per_hv = collections.defaultdict(list)
unassigned = [p for p in file_diffs if not owners[p]]
for p in file_diffs:
    for hv in owners[p]:
        per_hv[hv].append(p)

all_hvs = sorted(set(h for _, h in resolved) | set(subjects))
index = []
for hv in all_hvs:
    files = per_hv.get(hv, [])
    shared = [p for p in files if len(owners[p]) > 1]
    with open(f'{out}/HV-{hv:03d}.patch', 'w') as fh:
        fh.write(f'# HV-{hv}: {subjects.get(hv, "")}\n')
        if shared:
            fh.write('# Shared with other commits (combined final diff): ' + ', '.join(
                f'{p} [{",".join("HV-%d" % o for o in sorted(owners[p]))}]' for p in shared) + '\n')
        for p in files:
            fh.write(file_diffs[p])
    index.append({'hv': hv, 'subject': subjects.get(hv, ''), 'files': files, 'shared': shared})

with open(f'{out}/INDEX.json', 'w') as fh:
    json.dump({'commits': index, 'unassigned_files': unassigned,
               'owners': {p: sorted(o) for p, o in owners.items()},
               'tier': tier}, fh, indent=1)
with open(f'{out}/INDEX.txt', 'w') as fh:
    for c in index:
        fh.write(f"HV-{c['hv']}\t{len(c['files'])} files ({len(c['shared'])} shared)\t{c['subject']}\n")
    fh.write(f'\nUnassigned files ({len(unassigned)}):\n' + ''.join(f'  {p}\n' for p in unassigned))

n = len(file_diffs)
print(f'{trial.split("/")[-2]}: {len(index)} commits, {n} files, {n - len(unassigned)} attributed, '
      f'{len(unassigned)} unassigned, {sum(1 for p in file_diffs if len(owners[p]) > 1)} shared, '
      f'{sum(1 for c in index if not c["files"])} commits with no files, '
      f'{sum(1 for p in file_diffs if owners[p] and tier[p] == "mention")} by mention only')
