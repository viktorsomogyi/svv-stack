"""Estimate a trial's model cost from Claude Code's logs.

    python3 evals/swe-sweep/cost.py <job folder or agent/claude-code.txt> [--hours H]

Claude Code writes `total_cost_usd` only when a session ends on its own, so a trial
that hits its timeout has no total. This script prices every assistant message, the
main session's and its subagents', at list prices, and scales the result to `--hours`
(default 12, the full agent budget) from the elapsed time.

It reads the session logs in `agent/sessions/` when they exist. The stream-json in
`claude-code.txt` records each message's usage when the message starts, so its output
token counts are far too low: in one trial, 9,000 against the session logs' 473,000.

When the Aiven AI Gateway's key file exists, it prices with the rates the gateway's
`/v1/models` lists, cached for an hour in ~/.cache/svv-stack-eval/. Otherwise, or with
SVV_PRICES=list, it uses Anthropic's list prices.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import time
import urllib.request
from collections import defaultdict
from datetime import datetime
from pathlib import Path

# $ per million tokens: input, output, cache read, cache write (5 minutes).
LIST_PRICES = {
    "claude-fable-5-2": (8.0, 40.0, 0.20, 10.0),
    "claude-opus-5-5": (4.0, 20.0, 0.20, 5.0),
    "claude-sonnet-5-5": (2.0, 10.0, 0.10, 2.5),
    "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125),
}
GATEWAY_URL = os.environ.get("GATEWAY_URL", "https://ai.aiven.io")
GATEWAY_KEY = Path(os.environ.get("GATEWAY_KEY_FILE", "~/.config/aiven/ai-gateway-key")).expanduser()
CACHE = Path("~/.cache/svv-stack-eval/gateway-prices.json").expanduser()


def gateway_prices() -> dict[str, tuple[float, float, float, float]] | None:
    if os.environ.get("SVV_PRICES") == "list" or not GATEWAY_KEY.is_file():
        return None
    if CACHE.is_file() and time.time() - CACHE.stat().st_mtime < 3600:
        return {k: tuple(v) for k, v in json.loads(CACHE.read_text()).items()}
    request = urllib.request.Request(
        f"{GATEWAY_URL}/v1/models",
        headers={"Authorization": f"Bearer {GATEWAY_KEY.read_text().strip()}"},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            models = json.load(response).get("data", [])
    except OSError as error:
        print(f"  could not read gateway prices ({type(error).__name__}); using list prices")
        return None
    prices = {
        m["id"]: (
            m["input_usd_per_million_tokens"],
            m["output_usd_per_million_tokens"],
            m["cache_read_usd_per_million_tokens"],
            m["cache_write_usd_per_million_tokens"],
        )
        for m in models
        if "input_usd_per_million_tokens" in m
    }
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(prices))
    return prices


PRICES = gateway_prices() or LIST_PRICES
PRICE_SOURCE = f"gateway {GATEWAY_URL}" if PRICES is not LIST_PRICES else "Anthropic list"


def price_of(model: str) -> tuple[float, float, float, float]:
    name = model.split("[")[0]
    if name in PRICES:
        return PRICES[name]
    family = next((f for f in ("fable", "opus", "sonnet", "haiku") if f in name), "opus")
    return next(v for k, v in LIST_PRICES.items() if family in k)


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


def read_messages(paths: list[Path]) -> tuple[dict, list[datetime], float | None]:
    """Final usage per message id, every timestamp, and Claude Code's own total if any."""
    final: dict[str, tuple[str, dict]] = {}
    times: list[datetime] = []
    own_total = None
    for path in paths:
        for line in path.open():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            when = timestamp(event)
            if when:
                times.append(when)
            if event.get("type") == "result" and event.get("total_cost_usd") is not None:
                own_total = event["total_cost_usd"]
            if event.get("type") != "assistant":
                continue
            message = event.get("message") or {}
            usage, message_id = message.get("usage"), message.get("id")
            if not usage or not message_id:
                continue
            previous = final.get(message_id)
            if previous is None or (usage.get("output_tokens") or 0) >= (previous[1].get("output_tokens") or 0):
                final[message_id] = (message.get("model", "unknown"), usage)
    return final, times, own_total


def summarize(transcript: Path, hours: float) -> None:
    sessions = transcript.parent / "sessions"
    logs = [Path(p) for p in glob.glob(str(sessions / "**" / "*.jsonl"), recursive=True)]
    source = "session logs" if logs else "stream (output tokens undercounted)"
    final, times, own_total = read_messages(logs or [transcript])
    if logs:
        own_total = read_messages([transcript])[2]

    cost_by_model: dict[str, float] = defaultdict(float)
    count = defaultdict(int)
    for model, usage in final.values():
        price_in, price_out, price_read, price_write = price_of(model)
        cost_by_model[model] += (
            (usage.get("input_tokens") or 0) * price_in
            + (usage.get("output_tokens") or 0) * price_out
            + (usage.get("cache_read_input_tokens") or 0) * price_read
            + (usage.get("cache_creation_input_tokens") or 0) * price_write
        ) / 1e6
        count[model] += 1

    total = sum(cost_by_model.values())
    print(f"== {transcript} ({source}, {PRICE_SOURCE} prices)")
    for model, cost in sorted(cost_by_model.items(), key=lambda item: -item[1]):
        print(f"  {model}: {count[model]} messages, ${cost:.2f}")
    print(f"  estimated total: ${total:.2f}")
    if own_total is not None:
        print(f"  Claude Code's own total: ${own_total:.2f}")
    if len(times) >= 2:
        elapsed = (max(times) - min(times)).total_seconds() / 3600
        if elapsed > 0:
            print(f"  elapsed: {elapsed:.2f} h, ${total / elapsed:.2f} per hour")
            print(f"  scaled to {hours:g} h: about ${total / elapsed * hours:.0f} (the first hour's hunt makes this high)")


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
