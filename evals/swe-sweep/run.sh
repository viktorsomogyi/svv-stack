#!/usr/bin/env bash
# Run a SWE-sweep task locally with Harbor. See README.md in this folder.
#
#   evals/swe-sweep/run.sh [oracle|svv|vanilla] [extra harbor run args...]
#   evals/swe-sweep/run.sh grade <model.patch> [extra harbor run args...]
set -euo pipefail

mode=${1:-svv}
[ $# -gt 0 ] && shift

here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
task=${TASK:-pulsar}
sweep_dir=${SWE_SWEEP_DIR:-$HOME/dev/github/facebookresearch/swe-sweep}
# Tasks ask for 16 vCPU and 64 GiB. Default to what the Docker VM has, capped at that,
# and leave 4 GiB of the VM's memory for Docker itself.
read -r vm_cpus vm_mem_bytes vm_arch < <(docker info --format '{{.NCPU}} {{.MemTotal}} {{.Architecture}}')
vm_mem_mb=$(( vm_mem_bytes / 1048576 - 4096 ))
cpus=${CPUS:-$(( vm_cpus < 16 ? vm_cpus : 16 ))}
memory_mb=${MEMORY_MB:-$(( vm_mem_mb < 65536 ? vm_mem_mb : 65536 ))}
jobs_dir=${JOBS_DIR:-$here/jobs}
models_toml=${SVV_MODELS_TOML:-$HOME/.config/svv-stack/models.toml}
gateway_url=${GATEWAY_URL:-https://ai.aiven.io}
gateway_key=${GATEWAY_KEY_FILE:-$HOME/.config/aiven/ai-gateway-key}

if [ ! -d "$sweep_dir" ]; then
  git clone https://github.com/facebookresearch/swe-sweep.git "$sweep_dir"
fi
(cd "$sweep_dir" && uv sync -q)

task_dir="$sweep_dir/tasks/swe-sweep__$task"
[ -f "$task_dir/task.toml" ] || { echo "unknown task: $task" >&2; exit 1; }

# Every run uses its own copy of the task, under tasks/<timestamp>/, so a run that
# starts later can't rebuild the copy an earlier run still grades from. The copy:
# - Exports every commit as its own patch file when the agent phase ends, into
#   artifacts/logs/artifacts/commits/. Harbor removes the sandbox and its history
#   right after, and the task's own collect step keeps only the combined model.patch.
# - On an arm64 Docker VM, such as Colima on Apple silicon, pins the aarch64 build of
#   the grader's Python: the verifier image pins an x86_64 build, which can't run in
#   arm64 images.
# - On arm64, applies env/<task>.toml, which adapts grading to this VM, such as a test
#   the visible suite skips because it can't pass offline. See adapt_task.py.
pbs_x86="cpython-3.12.14%2B20260924-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz"
pbs_x86_sha=269b2c99e4db15b242bf01832f4fea1e8f1a664f273cff519393f296e9820b41
pbs_arm="cpython-3.12.14%2B20260924-aarch64-unknown-linux-gnu-install_only_stripped.tar.gz"
pbs_arm_sha=c8499b61252c433280f134df954464d19811527b31cb920c35fc6967c1222e35
patched="$here/tasks/$(date +%Y%m%d-%H%M%S)-$$/swe-sweep__$task"
mkdir -p "$(dirname "$patched")"
cp -R "$task_dir" "$patched"
env_file=""
case "$vm_arch" in
  aarch64|arm64)
    verifier="$patched/tests/Dockerfile"
    if grep -q "$pbs_x86" "$verifier"; then
      grep -q "$pbs_x86_sha" "$verifier" || { echo "unexpected Python checksum in $verifier" >&2; exit 1; }
      sed -i.orig -e "s/$pbs_x86/$pbs_arm/" -e "s/$pbs_x86_sha/$pbs_arm_sha/" "$verifier"
      rm "$verifier.orig"
      echo "arm64: grading with the aarch64 Python build" >&2
    fi
    [ -f "$here/env/$task.toml" ] && env_file="$here/env/$task.toml"
    ;;
esac
"$sweep_dir/.venv/bin/python" -I "$here/adapt_task.py" "$patched" "$env_file" >&2
task_dir=$patched
echo "task copy at $task_dir" >&2

# The main session must wait for its subagents in its turn, not end the turn and
# schedule a wake-up: headless Claude Code cancels background work left idle.
no_schedule_tools="ScheduleWakeup,CronCreate"

args=(
  --path "$task_dir"
  --jobs-dir "$jobs_dir"
  --n-concurrent 1
  --override-cpus "$cpus"
  --override-memory-mb "$memory_mb"
  --yes
)

# AUTH=api uses ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN. AUTH=gateway uses the
# key file that `avn-aig setup` saves. AUTH=auto (the default) picks api when either
# variable is set, otherwise the gateway when its key file exists.
resolve_auth() {
  auth=${AUTH:-auto}
  if [ "$auth" = auto ]; then
    if [ -n "${ANTHROPIC_API_KEY:-}" ] || [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]; then
      auth=api
    elif [ -f "$gateway_key" ]; then
      auth=gateway
    else
      echo "set ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN, or run avn-aig setup claude" >&2
      exit 1
    fi
  fi
  case "$auth" in
    api)
      model=${MODEL:-anthropic/$default_model}
      args+=(--model "$model" --allow-agent-host api.anthropic.com)
      echo "auth: Anthropic API, model $model" >&2
      ;;
    gateway)
      [ -f "$gateway_key" ] || { echo "no gateway key at $gateway_key; run avn-aig setup claude" >&2; exit 1; }
      host=${gateway_url#*://}
      host=${host%%/*}
      host=${host%%:*}
      model=${MODEL:-$default_model[1m]}
      args+=(
        --model "$model"
        --ae "ANTHROPIC_BASE_URL=$gateway_url"
        --agent-kwarg "gateway_key_file=$gateway_key"
        --allow-agent-host "$host"
      )
      echo "auth: gateway $gateway_url, model $model" >&2
      ;;
    *)
      echo "AUTH must be auto, api, or gateway" >&2
      exit 2
      ;;
  esac
}

# Print-mode Claude Code stops waiting for background work, background commands, and
# stalled subagents after 10 minutes by default, which killed a trial's fix in
# progress. Raise every limit to 1.5 hours, or to CLAUDE_LIMIT_MS. That stays under
# the documented 2-hour maximum for a background command and covers a long Maven run.
add_claude_limits() {
  local limit=${CLAUDE_LIMIT_MS:-5400000}
  # Each limit can also be set on its own, for the probe.
  local wait=${CLAUDE_BG_WAIT_MS:-$limit} stall=${CLAUDE_STALL_MS:-$limit}
  local bash_default=${CLAUDE_BASH_DEFAULT_MS:-$limit} bash_max=${CLAUDE_BASH_MAX_MS:-$limit}
  echo "claude limits (ms): background wait $wait, subagent stall $stall, command default $bash_default, command max $bash_max" >&2
  local env
  env=$(printf '{"CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS": "%s", "CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS": "%s", "BASH_DEFAULT_TIMEOUT_MS": "%s", "BASH_MAX_TIMEOUT_MS": "%s"}' "$wait" "$stall" "$bash_default" "$bash_max")
  args+=(--agent-kwarg "claude_env=$env")
}

default_model=claude-opus-5-5

case "$mode" in
  oracle)
    args+=(--agent oracle)
    ;;
  probe)
    # A short run that checks the limits above instead of working on the task.
    default_model=claude-sonnet-5-5
    resolve_auth
    work=$(mktemp -d "${TMPDIR:-/tmp}/svv-stack-probe.XXXXXX")
    trap 'rm -rf "$work"' EXIT
    # PROBE=wait: a busy background subagent while the main session idles, which
    # tests the background wait limit. PROBE=commands: foreground, background, and
    # subagent commands, which test the command limits.
    case "${PROBE:-wait}" in
      wait) probe_template="$here/probe-wait.md.j2" ;;
      commands) probe_template="$here/probe.md.j2" ;;
      *) echo "PROBE must be wait or commands" >&2; exit 2 ;;
    esac
    sed "s/__BG_SECONDS__/${PROBE_BG_SECONDS:-150}/" "$probe_template" > "$work/probe.md.j2"
    args+=(
      --agent svv_agent:ClaudeCodeEval
      --agent-kwarg "prompt_template_path=$work/probe.md.j2"
      --agent-kwarg disable_web_search=true
      --agent-kwarg "disallowed_tools=$no_schedule_tools"
      --disable-verification
    )
    case " $* " in
      *" --agent-timeout-multiplier"*) ;;
      *) args+=(--agent-timeout-multiplier 0.0139) ;;
    esac
    add_claude_limits
    ;;
  grade)
    [ $# -gt 0 ] && [ -f "$1" ] || { echo "usage: $0 grade <model.patch> [extra harbor run args...]" >&2; exit 2; }
    patch=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
    shift
    args+=(--agent swesweep.patch_agent:PatchAgent --agent-kwarg "patch_path=$patch")
    ;;
  vanilla)
    resolve_auth
    args+=(
      --agent svv_agent:ClaudeCodeEval
      --agent-kwarg disable_web_search=true
      --agent-kwarg "disallowed_tools=$no_schedule_tools"
    )
    # VANILLA_PROMPT=eval (the default): the svv prompt's steps and rules without
    # the skills, for an A/B comparison. VANILLA_PROMPT=task: SWE-sweep's instruction only.
    case "${VANILLA_PROMPT:-eval}" in
      eval) args+=(--agent-kwarg "prompt_template_path=$here/prompt-vanilla.md.j2") ;;
      task) ;;
      *) echo "VANILLA_PROMPT must be eval or task" >&2; exit 2 ;;
    esac
    echo "vanilla prompt: ${VANILLA_PROMPT:-eval}" >&2
    add_claude_limits
    ;;
  svv)
    resolve_auth
    hunt_mode=${HUNT_MODE:-balanced}
    case "$hunt_mode" in
      quick|balanced|deep) ;;
      *) echo "HUNT_MODE must be quick, balanced, or deep" >&2; exit 2 ;;
    esac
    # Eval role overrides over your models file. SVV_ROLES unset: roles.toml. Empty: none.
    roles_file=${SVV_ROLES-$here/roles.toml}
    echo "hunt mode: $hunt_mode; roles:" >&2
    overrides=$("$sweep_dir/.venv/bin/python" -I "$here/role_overrides.py" "$roles_file" "$models_toml" "$auth")

    work=$(mktemp -d "${TMPDIR:-/tmp}/svv-stack-eval.XXXXXX")
    trap 'rm -rf "$work"' EXIT
    stage="$work/plugin"
    mkdir -p "$stage"
    for path in .claude-plugin plugin.json package.json skills agents docs licenses LICENSE README.md; do
      cp -R "$repo/$path" "$stage/"
    done
    sed "s/__HUNT_MODE__/$hunt_mode/" "$here/prompt.md.j2" > "$work/prompt.md.j2"
    args+=(
      --agent svv_agent:SvvStackClaudeCode
      --agent-kwarg "plugin_src=$stage"
      --agent-kwarg "prompt_template_path=$work/prompt.md.j2"
      --agent-kwarg disable_web_search=true
      --agent-kwarg "disallowed_tools=$no_schedule_tools"
    )
    if [ -f "$models_toml" ]; then
      args+=(--agent-kwarg "models_toml=$models_toml")
    fi
    if [ "$overrides" != "{}" ]; then
      args+=(--agent-kwarg "role_overrides=$overrides")
    fi
    add_claude_limits
    ;;
  *)
    echo "usage: $0 [oracle|probe|svv|vanilla|grade <model.patch>] [extra harbor run args...]" >&2
    exit 2
    ;;
esac

cd "$sweep_dir"
PYTHONPATH="$here${PYTHONPATH:+:$PYTHONPATH}" uv run harbor run "${args[@]}" "$@"
