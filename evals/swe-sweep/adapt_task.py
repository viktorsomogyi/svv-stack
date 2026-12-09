"""Adapt a copy of a SWE-sweep task to this machine's environment.

    python adapt_task.py <task copy> <env file>

The env file is TOML with two optional keys:

- `surefire_excludes`: Surefire exclude patterns for the visible suite, such as a test
  that can't pass offline and would make Pulsar's fail-fast listener skip the rest of
  its fork. They reach Maven through `-Dsurefire.excludesFile`. The per-bug runs pass
  `-Dtest`, which overrides excludes, so they still run their selected tests.
- `ignored`: test ids to move from `passing` to `ignored` in `base_tests.json.gz`,
  for tests that never get a real run on this machine. Every id must be in `passing`.
"""

import gzip
import json
import sys
import tomllib
from pathlib import Path

EXCLUDES_NAME = "swesweep_surefire_excludes.txt"
EXCLUDES_PATH = f"/tests/{EXCLUDES_NAME}"


def add_surefire_excludes(tests: Path, patterns: list[str]) -> None:
    (tests / EXCLUDES_NAME).write_text("\n".join(patterns) + "\n")
    bundle_path = tests / "swesweep_eval.json"
    bundle = json.loads(bundle_path.read_text())
    suite = bundle["reproduction"]["suite"]
    if suite.get("type") != "maven":
        raise SystemExit(f"surefire_excludes needs a maven suite, not {suite.get('type')}")
    flag = f"-Dsurefire.excludesFile={EXCLUDES_PATH}"
    if flag not in suite["mvn_args"]:
        suite["mvn_args"].append(flag)
    bundle_path.write_text(json.dumps(bundle, indent=2) + "\n")
    print(f"visible suite skips {len(patterns)} surefire pattern(s)")


def ignore_tests(tests: Path, ids: list[str]) -> None:
    base_path = tests / "base_tests.json.gz"
    with gzip.open(base_path, "rt") as f:
        base = json.load(f)
    missing = sorted(set(ids) - set(base["passing"]))
    if missing:
        raise SystemExit(f"{len(missing)} ignored tests aren't in passing, such as {missing[0]}")
    drop = set(ids)
    base["passing"] = [test for test in base["passing"] if test not in drop]
    base["ignored"] = sorted(set(base.get("ignored", [])) | drop)
    with gzip.open(base_path, "wt") as f:
        json.dump(base, f)
    print(f"ignored {len(drop)} test(s); {len(base['passing'])} gate regressions")


def add_commit_export(task: Path) -> None:
    """Save every commit as its own patch file, and the svv-stack ledger, when
    the agent phase ends.

    Harbor removes the sandbox, and with it the repository's history, right after
    the run. The task's own collect step keeps only the combined `model.patch`.
    hunt-and-verify keeps its ledger under the repository's git directory, so it
    goes with the sandbox too; a vanilla run has none.
    """
    config_path = task / "task.toml"
    config = tomllib.loads(config_path.read_text())
    repo = config["environment"]["workdir"]
    out = "/logs/artifacts/commits"
    ledger = "/logs/artifacts/svv-stack-ledger"
    command = (
        f"mkdir -p {out} && cd {repo} && "
        f"git format-patch -q --zero-commit -o {out} baseline..HEAD && "
        f"git log --reverse --format='%h %ad %s' --date=iso baseline..HEAD > {out}/INDEX.txt && "
        f"d=$(git rev-parse --git-dir)/svv-stack; "
        f"if [ -d \"$d\" ]; then mkdir -p {ledger} && cp -R \"$d\"/. {ledger}/; fi"
    )
    with config_path.open("a") as f:
        f.write(f"\n# svv-stack eval: one patch file per commit, for auditing.\n[[verifier.collect]]\n"
                f"command = {json.dumps(command)}\ntimeout_sec = 900\n")
    print("commits and the svv-stack ledger are exported to artifacts/logs/artifacts/")


def main() -> None:
    task = Path(sys.argv[1])
    add_commit_export(task)
    if len(sys.argv) < 3 or not sys.argv[2]:
        return
    env = tomllib.loads(Path(sys.argv[2]).read_text())
    tests = task / "tests"
    if env.get("surefire_excludes"):
        add_surefire_excludes(tests, env["surefire_excludes"])
    if env.get("ignored"):
        ignore_tests(tests, env["ignored"])


if __name__ == "__main__":
    main()
