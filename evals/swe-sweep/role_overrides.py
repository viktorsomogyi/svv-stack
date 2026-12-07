"""Print the eval's role overrides as JSON, and the resulting roles on stderr.

    python role_overrides.py <roles file or ""> <models.toml> <api|gateway>

The overrides come from the roles file's [roles] table. Through the gateway, which has
no Fable model, a role that would end up on Fable, by override, models file, or default,
moves to `claude-opus-5-5 high`.
"""

import json
import sys
import tomllib
from pathlib import Path

DEFAULTS = {  # docs/models.md
    "implement": "claude-opus-5-5 medium",
    "review": "claude-opus-5-5 high",
    "verify": "claude-opus-5-5 high",
    "explore": "claude-sonnet-5-5 medium",
    "investigate": "claude-fable-5-2 high",
    "cleanup": "claude-opus-5-5 medium",
    "inventory": "claude-haiku-5-5 high",
}
GATEWAY_FABLE_STAND_IN = "claude-opus-5-5 high"


def roles_of(path: str) -> dict[str, str]:
    if not path or not Path(path).is_file():
        return {}
    return dict(tomllib.loads(Path(path).read_text()).get("roles", {}))


def main() -> None:
    roles_file, models_file, auth = sys.argv[1], sys.argv[2], sys.argv[3]
    overrides = roles_of(roles_file)
    configured = roles_of(models_file)
    effective = {**DEFAULTS, **configured, **overrides}
    if auth == "gateway":
        for role, value in effective.items():
            if value.startswith("claude-fable"):
                overrides[role] = effective[role] = GATEWAY_FABLE_STAND_IN
    for role in DEFAULTS:
        source = "eval override" if role in overrides else "models file" if role in configured else "default"
        print(f"  {role:12s} {effective[role]:28s} ({source})", file=sys.stderr)
    print(json.dumps(overrides))


if __name__ == "__main__":
    main()
