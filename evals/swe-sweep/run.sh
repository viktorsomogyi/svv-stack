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

# On an arm64 Docker VM, such as Colima on Apple silicon, grade from a copy of the task
# with two changes:
# - The verifier image pins an x86_64 build of the grader's Python, which can't run in
#   arm64 images. The copy pins the aarch64 build of the same release.
# - env/<task>.toml adapts grading to this VM, such as a test the visible suite skips
#   because it can't pass offline. adapt_task.py applies it; its docstring has the keys.
pbs_x86="cpython-3.12.14%2B20260924-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz"
pbs_x86_sha=269b2c99e4db15b242bf01832f4fea1e8f1a664f273cff519393f296e9820b41
pbs_arm="cpython-3.12.14%2B20260924-aarch64-unknown-linux-gnu-install_only_stripped.tar.gz"
pbs_arm_sha=c8499b61252c433280f134df954464d19811527b31cb920c35fc6967c1222e35
case "$vm_arch" in
  aarch64|arm64)
    verifier="$task_dir/tests/Dockerfile"
    env_file="$here/env/$task.toml"
    patched="$here/tasks/swe-sweep__$task"
    rm -rf "$patched"
    mkdir -p "$here/tasks"
    cp -R "$task_dir" "$patched"
    if grep -q "$pbs_x86" "$verifier"; then
      grep -q "$pbs_x86_sha" "$verifier" || { echo "unexpected Python checksum in $verifier" >&2; exit 1; }
      sed -i.orig -e "s/$pbs_x86/$pbs_arm/" -e "s/$pbs_x86_sha/$pbs_arm_sha/" "$patched/tests/Dockerfile"
      rm "$patched/tests/Dockerfile.orig"
      echo "arm64: grading with the aarch64 Python build" >&2
    fi
    if [ -f "$env_file" ]; then
      printf 'arm64: ' >&2
      "$sweep_dir/.venv/bin/python" -I "$here/adapt_task.py" "$patched" "$env_file" >&2
    fi
    task_dir=$patched
    echo "arm64: task copy at $task_dir" >&2
    ;;
esac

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
      model=${MODEL:-anthropic/claude-opus-5-5}
      args+=(--model "$model" --allow-agent-host api.anthropic.com)
      echo "auth: Anthropic API, model $model" >&2
      ;;
    gateway)
      [ -f "$gateway_key" ] || { echo "no gateway key at $gateway_key; run avn-aig setup claude" >&2; exit 1; }
      host=${gateway_url#*://}
      host=${host%%/*}
      host=${host%%:*}
      model=${MODEL:-claude-opus-5-5[1m]}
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

case "$mode" in
  oracle)
    args+=(--agent oracle)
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
    )
    ;;
  svv)
    resolve_auth
    hunt_mode=${HUNT_MODE:-balanced}
    case "$hunt_mode" in
      quick|balanced|deep) ;;
      *) echo "HUNT_MODE must be quick, balanced, or deep" >&2; exit 2 ;;
    esac
    # Unset: Sonnet, to keep the high-risk hunters affordable. Empty: the models file's
    # value or the role's default, except through the gateway, which has no Fable model.
    investigate=${INVESTIGATE-claude-sonnet-5-5 high}
    if [ -z "$investigate" ] && [ "$auth" = gateway ]; then
      investigate="claude-opus-5-5 high"
    fi
    echo "hunt mode: $hunt_mode, investigate role: ${investigate:-from the models file}" >&2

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
    )
    if [ -f "$models_toml" ]; then
      args+=(--agent-kwarg "models_toml=$models_toml")
    fi
    if [ -n "$investigate" ]; then
      args+=(--agent-kwarg "role_overrides={\"investigate\": \"$investigate\"}")
    fi
    ;;
  *)
    echo "usage: $0 [oracle|svv|vanilla|grade <model.patch>] [extra harbor run args...]" >&2
    exit 2
    ;;
esac

cd "$sweep_dir"
PYTHONPATH="$here${PYTHONPATH:+:$PYTHONPATH}" uv run harbor run "${args[@]}" "$@"
