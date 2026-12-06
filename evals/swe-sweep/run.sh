#!/usr/bin/env bash
# Run a SWE-sweep task locally with Harbor. See README.md in this folder.
#
#   evals/swe-sweep/run.sh [oracle|svv|vanilla] [extra harbor run args...]
set -euo pipefail

mode=${1:-svv}
[ $# -gt 0 ] && shift

here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
task=${TASK:-pulsar}
sweep_dir=${SWE_SWEEP_DIR:-$HOME/dev/github/facebookresearch/swe-sweep}
# Tasks ask for 16 vCPU and 64 GiB. Default to what the Docker VM has, capped at that,
# and leave 4 GiB of the VM's memory for Docker itself.
read -r vm_cpus vm_mem_bytes < <(docker info --format '{{.NCPU}} {{.MemTotal}}')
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
  vanilla)
    resolve_auth
    args+=(
      --agent svv_agent:ClaudeCodeEval
      --agent-kwarg disable_web_search=true
    )
    ;;
  svv)
    resolve_auth
    stage=$(mktemp -d "${TMPDIR:-/tmp}/svv-stack-plugin.XXXXXX")
    trap 'rm -rf "$stage"' EXIT
    for path in .claude-plugin plugin.json package.json skills agents docs licenses LICENSE README.md; do
      cp -R "$repo/$path" "$stage/"
    done
    args+=(
      --agent svv_agent:SvvStackClaudeCode
      --agent-kwarg "plugin_src=$stage"
      --agent-kwarg "prompt_template_path=$here/prompt.md.j2"
      --agent-kwarg disable_web_search=true
    )
    if [ -f "$models_toml" ]; then
      args+=(--agent-kwarg "models_toml=$models_toml")
    fi
    if [ "$auth" = gateway ]; then
      # The gateway has no Fable model, the default for the investigate role.
      args+=(--agent-kwarg "role_overrides={\"investigate\": \"${GATEWAY_INVESTIGATE:-claude-opus-5-5 high}\"}")
    fi
    ;;
  *)
    echo "usage: $0 [oracle|svv|vanilla] [extra harbor run args...]" >&2
    exit 2
    ;;
esac

cd "$sweep_dir"
PYTHONPATH="$here${PYTHONPATH:+:$PYTHONPATH}" uv run harbor run "${args[@]}" "$@"
