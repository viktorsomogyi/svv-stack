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
model=${MODEL:-anthropic/claude-opus-5-5}
# Tasks ask for 16 vCPU and 64 GiB. Default to what the Docker VM has, capped at that,
# and leave 4 GiB of the VM's memory for Docker itself.
read -r vm_cpus vm_mem_bytes < <(docker info --format '{{.NCPU}} {{.MemTotal}}')
vm_mem_mb=$(( vm_mem_bytes / 1048576 - 4096 ))
cpus=${CPUS:-$(( vm_cpus < 16 ? vm_cpus : 16 ))}
memory_mb=${MEMORY_MB:-$(( vm_mem_mb < 65536 ? vm_mem_mb : 65536 ))}
jobs_dir=${JOBS_DIR:-$here/jobs}
models_toml=${SVV_MODELS_TOML:-$HOME/.config/svv-stack/models.toml}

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

require_auth() {
  if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -z "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]; then
    echo "set ANTHROPIC_API_KEY, or CLAUDE_CODE_OAUTH_TOKEN plus CLAUDE_FORCE_OAUTH=1" >&2
    exit 1
  fi
}

case "$mode" in
  oracle)
    args+=(--agent oracle)
    ;;
  vanilla)
    require_auth
    args+=(
      --agent claude-code
      --model "$model"
      --agent-kwarg disable_web_search=true
      --allow-agent-host api.anthropic.com
    )
    ;;
  svv)
    require_auth
    stage=$(mktemp -d "${TMPDIR:-/tmp}/svv-stack-plugin.XXXXXX")
    trap 'rm -rf "$stage"' EXIT
    for path in .claude-plugin plugin.json package.json skills agents docs licenses LICENSE README.md; do
      cp -R "$repo/$path" "$stage/"
    done
    args+=(
      --agent svv_agent:SvvStackClaudeCode
      --model "$model"
      --agent-kwarg "plugin_src=$stage"
      --agent-kwarg "prompt_template_path=$here/prompt.md.j2"
      --agent-kwarg disable_web_search=true
      --allow-agent-host api.anthropic.com
    )
    if [ -f "$models_toml" ]; then
      args+=(--agent-kwarg "models_toml=$models_toml")
    fi
    ;;
  *)
    echo "usage: $0 [oracle|svv|vanilla] [extra harbor run args...]" >&2
    exit 2
    ;;
esac

cd "$sweep_dir"
PYTHONPATH="$here${PYTHONPATH:+:$PYTHONPATH}" uv run harbor run "${args[@]}" "$@"
