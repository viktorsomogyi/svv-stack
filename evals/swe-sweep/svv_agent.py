"""Harbor agents that run Claude Code for the SWE-sweep eval.

`ClaudeCodeEval` is Harbor's claude-code agent with two additions: it installs
Claude Code without nodejs and npm on non-Alpine images, and it can reach the
model through an Anthropic-compatible gateway that authenticates with a key
file, such as the Aiven AI Gateway. `SvvStackClaudeCode` also loads the
svv-stack plugin.
"""

from __future__ import annotations

import json
import shlex
import tempfile
import tomllib
from pathlib import Path

from pydantic import Field

from harbor.agents.installed.claude_code import ClaudeCode, ClaudeCodeOptions

REMOTE_PLUGIN_DIR = "/opt/svv-stack"
REMOTE_MODELS_TMP = "/tmp/svv-stack-models.toml"
REMOTE_GATEWAY_KEY = "/opt/svv-gateway/key"

# The aliases the Agent tool accepts, mapped the way `avn-aig claude` maps them.
GATEWAY_ALIASES = {
    "OPUS": "claude-opus-5-5[1m]",
    "SONNET": "claude-sonnet-5-5[1m]",
    "HAIKU": "claude-haiku-5-5[1m]",
    "FABLE": "claude-opus-5-5[1m]",
}


class ClaudeCodeEvalOptions(ClaudeCodeOptions):
    gateway_key_file: str | None = Field(
        default=None,
        description="Host file that holds the gateway key. Set ANTHROPIC_BASE_URL to the gateway too.",
    )
    claude_env: dict[str, str | int] | None = Field(
        default=None,
        description="Extra environment variables for every claude command.",
    )


class ClaudeCodeEval(ClaudeCode):
    options_model = ClaudeCodeEvalOptions
    options: ClaudeCodeEvalOptions

    @staticmethod
    def name() -> str:
        return "claude-code-eval"

    @property
    def _gateway(self) -> bool:
        return bool(self.options.gateway_key_file)

    async def install(self, environment) -> None:
        # Harbor installs nodejs and npm everywhere, but only its Alpine path uses
        # them, and old Debian task images don't ship npm.
        alpine = await environment.exec(command="command -v apk", user="root")
        if alpine.return_code == 0 or await self._installed_claude_satisfies_version(environment):
            await super().install(environment)
            return
        await self.ensure_system_dependencies(environment, ("curl", "bash", "procps"))
        version = f" {self._version}" if self._version else ""
        await self.exec_as_agent(
            environment,
            command=(
                "set -euo pipefail; "
                "curl -fsSL https://downloads.claude.ai/claude-code-releases/bootstrap.sh"
                f" | bash -s --{version} && "
                "echo 'export PATH=\"$HOME/.local/bin:$PATH\"' >> ~/.bashrc && "
                'export PATH="$HOME/.local/bin:$PATH" && claude --version'
            ),
        )

    def build_cli_flags(self) -> str:
        flags = super().build_cli_flags()
        if self._gateway:
            settings = json.dumps({"apiKeyHelper": f"cat {REMOTE_GATEWAY_KEY}"})
            flags = f"{flags} --settings {shlex.quote(settings)}"
        return flags.strip()

    async def exec_as_agent(self, environment, command, env=None, cwd=None, timeout_sec=None):
        if env is not None and self.options.claude_env:
            # Such as the print-mode limits on background work, which default to 10
            # minutes and killed a trial's fix in progress.
            env = {**env, **{key: str(value) for key, value in self.options.claude_env.items()}}
        if env is not None and self._gateway:
            # With a base URL, Harbor points every alias and every subagent at the
            # session model, which would undo svv-stack's per-role routing.
            env = dict(env)
            env.pop("CLAUDE_CODE_SUBAGENT_MODEL", None)
            for tier, model in GATEWAY_ALIASES.items():
                env[f"ANTHROPIC_DEFAULT_{tier}_MODEL"] = model
            env["CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY"] = "1"
        return await super().exec_as_agent(environment, command, env=env, cwd=cwd, timeout_sec=timeout_sec)

    async def _upload_private_file(self, environment, source: Path, target: str) -> None:
        await self.exec_as_root(environment, command=f"mkdir -p {shlex.quote(str(Path(target).parent))}")
        await environment.upload_file(source, target)
        quoted = shlex.quote(target)
        owner = environment.default_user
        chown = f"chown {shlex.quote(str(owner))} {quoted} && " if owner is not None else ""
        await self.exec_as_root(environment, command=f"{chown}chmod 600 {quoted}")

    async def run(self, instruction, environment, context) -> None:
        if self._gateway:
            key = Path(self.options.gateway_key_file).expanduser().resolve()
            if not key.is_file():
                raise ValueError(f"gateway key file does not exist: {key}")
            await self._upload_private_file(environment, key, REMOTE_GATEWAY_KEY)
        await super().run(instruction, environment, context)


class SvvStackClaudeCodeOptions(ClaudeCodeEvalOptions):
    plugin_src: str = Field(description="Host folder that holds the staged svv-stack plugin.")
    models_toml: str | None = Field(
        default=None,
        description="Host svv-stack models.toml to install as ~/.config/svv-stack/models.toml.",
    )
    role_overrides: dict[str, str] | None = Field(
        default=None,
        description="Roles to set in the installed models.toml, such as a model the gateway offers.",
    )


def _toml_value(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, list):
        return "[" + ", ".join(_toml_value(item) for item in value) + "]"
    return json.dumps(str(value))


def render_models_toml(source: Path | None, overrides: dict[str, str]) -> str:
    """Return a models.toml: the source file's settings with `overrides` applied to its roles."""
    text = source.read_text() if source else ""
    data = tomllib.loads(text)
    lines = [line for line in text.splitlines() if line.startswith("#")]
    lines.append(f"# Eval run: role overrides {sorted(overrides)}." if overrides else "# Eval run.")
    for key, value in data.items():
        if key != "roles":
            lines.append(f"{key} = {_toml_value(value)}")
    roles = {**data.get("roles", {}), **overrides}
    lines += ["", "[roles]"] + [f"{role} = {_toml_value(value)}" for role, value in roles.items()]
    return "\n".join(lines) + "\n"


class SvvStackClaudeCode(ClaudeCodeEval):
    options_model = SvvStackClaudeCodeOptions
    options: SvvStackClaudeCodeOptions

    @staticmethod
    def name() -> str:
        return "claude-code-svv-stack"

    def build_cli_flags(self) -> str:
        return f"{super().build_cli_flags()} --plugin-dir {REMOTE_PLUGIN_DIR}".strip()

    async def run(self, instruction, environment, context) -> None:
        plugin = Path(self.options.plugin_src).expanduser().resolve()
        if not (plugin / ".claude-plugin" / "plugin.json").is_file():
            raise ValueError(f"not a Claude Code plugin folder: {plugin}")
        await environment.upload_dir(plugin, REMOTE_PLUGIN_DIR)
        await self.exec_as_root(environment, command=f"chmod -R a+rX {REMOTE_PLUGIN_DIR}")

        source = Path(self.options.models_toml).expanduser().resolve() if self.options.models_toml else None
        overrides = self.options.role_overrides or {}
        if source or overrides:
            with tempfile.TemporaryDirectory(prefix="svv-models-") as folder:
                rendered = Path(folder) / "models.toml"
                rendered.write_text(render_models_toml(source, overrides))
                await environment.upload_file(rendered, REMOTE_MODELS_TMP)
            await self.exec_as_root(environment, command=f"chmod a+r {REMOTE_MODELS_TMP}")
            await self.exec_as_agent(
                environment,
                command=(
                    'mkdir -p "$HOME/.config/svv-stack" && '
                    f'cp {shlex.quote(REMOTE_MODELS_TMP)} "$HOME/.config/svv-stack/models.toml"'
                ),
            )

        await super().run(instruction, environment, context)
