"""Move environment-dependent tests from `passing` to `ignored` in a task copy.

    python3 ignore_tests.py <task copy>/tests/base_tests.json.gz <ignore list>

The grader treats a `passing` test that doesn't pass as a regression and skips the
ones in `ignored`. The ignore list holds one test id per line; `#` lines are comments.
Every listed id must be in `passing`, so a stale list fails loudly.
"""

import gzip
import json
import sys
from pathlib import Path


def main() -> None:
    base_path, list_path = Path(sys.argv[1]), Path(sys.argv[2])
    ids = [
        line.strip()
        for line in list_path.read_text().splitlines()
        if line.strip() and not line.startswith("#")
    ]
    with gzip.open(base_path, "rt") as f:
        base = json.load(f)
    passing = list(base["passing"])
    missing = sorted(set(ids) - set(passing))
    if missing:
        raise SystemExit(f"{len(missing)} listed tests aren't in passing, such as {missing[0]}")
    drop = set(ids)
    base["passing"] = [test for test in passing if test not in drop]
    base["ignored"] = sorted(set(base.get("ignored", [])) | drop)
    with gzip.open(base_path, "wt") as f:
        json.dump(base, f)
    print(f"ignored {len(drop)} environment-dependent tests; {len(base['passing'])} still gate regressions")


if __name__ == "__main__":
    main()
