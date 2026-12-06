"""Harbor agent that runs Claude Code with the svv-stack plugin loaded."""

from __future__ import annotations

import shlex
from pathlib import Path

from pydantic import Field

from harbor.agents.installed.claude_code import ClaudeCode, ClaudeCodeOptions

REMOTE_PLUGIN_DIR = "/opt/svv-stack"
REMOTE_MODELS_TMP = "/tmp/svv-stack-models.toml"


class SvvStackClaudeCodeOptions(ClaudeCodeOptions):
    plugin_src: str = Field(description="Host folder that holds the staged svv-stack plugin.")
    models_toml: str | None = Field(
        default=None,
        description="Host svv-stack models.toml to install as ~/.config/svv-stack/models.toml.",
    )


class SvvStackClaudeCode(ClaudeCode):
    options_model = SvvStackClaudeCodeOptions
    options: SvvStackClaudeCodeOptions

    @staticmethod
    def name() -> str:
        return "claude-code-svv-stack"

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
        return f"{super().build_cli_flags()} --plugin-dir {REMOTE_PLUGIN_DIR}".strip()

    async def run(self, instruction, environment, context) -> None:
        plugin = Path(self.options.plugin_src).expanduser().resolve()
        if not (plugin / ".claude-plugin" / "plugin.json").is_file():
            raise ValueError(f"not a Claude Code plugin folder: {plugin}")
        await environment.upload_dir(plugin, REMOTE_PLUGIN_DIR)
        await self.exec_as_root(environment, command=f"chmod -R a+rX {REMOTE_PLUGIN_DIR}")

        if self.options.models_toml:
            models = Path(self.options.models_toml).expanduser().resolve()
            await environment.upload_file(models, REMOTE_MODELS_TMP)
            await self.exec_as_root(environment, command=f"chmod a+r {REMOTE_MODELS_TMP}")
            await self.exec_as_agent(
                environment,
                command=(
                    'mkdir -p "$HOME/.config/svv-stack" && '
                    f'cp {shlex.quote(REMOTE_MODELS_TMP)} "$HOME/.config/svv-stack/models.toml"'
                ),
            )

        await super().run(instruction, environment, context)
