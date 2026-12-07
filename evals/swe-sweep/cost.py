"""Estimate a trial's model cost from its Claude Code transcript.

    python3 evals/swe-sweep/cost.py <job folder or agent/claude-code.txt> [--hours H]

Claude Code writes `total_cost_usd` only when a session ends on its own, so a trial
that hits its timeout has no total. This script prices every response in the
transcript, the main session's and its subagents', at list prices, and scales the
result to `--hours` (default 12, the full agent budget) from the elapsed time.
Gateway prices can differ from list prices.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

# $ per million tokens: input, output, cache read, cache write (5 minutes).
PRICES = {
    "fable": (8.0, 40.0, 0.20, 10.0),
    "opus": (4.0, 20.0, 0.20, 5.0),
    "sonnet": (2.0, 10.0, 0.10, 2.5),
    "haiku": (0.10, 0.50, 0.01, 0.125),
}


def transcripts(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    return sorted(target.glob("**/agent/claude-code.txt"))


def timestamp(event: dict) -> datetime | None:
    raw = event.get("timestamp") or event.get("written_at")
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def summarize(path: Path, hours: float) -> None:
    seen: set[str] = set()
    cost_by_model: dict[str, float] = defaultdict(float)
    responses = Counter()
    final_cost = None
    times = []
    for line in path.open():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        when = timestamp(event)
        if when:
            times.append(when)
        if event.get("type") == "result" and event.get("total_cost_usd") is not None:
            final_cost = event["total_cost_usd"]
        if event.get("type") != "assistant":
            continue
        message = event.get("message", {})
        usage = message.get("usage") or {}
        message_id = message.get("id")
        if not usage or not message_id or message_id in seen:
            continue
        seen.add(message_id)
        model = message.get("model", "unknown")
        tier = next((name for name in PRICES if name in model), "opus")
        price_in, price_out, price_read, price_write = PRICES[tier]
        cost_by_model[model] += (
            usage.get("input_tokens", 0) * price_in
            + usage.get("output_tokens", 0) * price_out
            + usage.get("cache_read_input_tokens", 0) * price_read
            + usage.get("cache_creation_input_tokens", 0) * price_write
        ) / 1e6
        responses[model] += 1

    total = sum(cost_by_model.values())
    print(f"== {path}")
    for model, cost in sorted(cost_by_model.items(), key=lambda item: -item[1]):
        print(f"  {model}: {responses[model]} responses, ${cost:.2f}")
    print(f"  estimated total: ${total:.2f}")
    if final_cost is not None:
        print(f"  Claude Code's own total: ${final_cost:.2f}")
    if len(times) >= 2:
        elapsed = (max(times) - min(times)).total_seconds() / 3600
        if elapsed > 0:
            print(f"  elapsed: {elapsed:.2f} h, ${total / elapsed:.2f} per hour")
            print(f"  scaled to {hours:g} h: about ${total / elapsed * hours:.0f}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("target", type=Path)
    parser.add_argument("--hours", type=float, default=12.0)
    args = parser.parse_args()
    found = transcripts(args.target)
    if not found:
        raise SystemExit(f"no agent/claude-code.txt under {args.target}")
    for path in found:
        summarize(path, args.hours)


if __name__ == "__main__":
    main()
