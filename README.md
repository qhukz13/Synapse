# Synapse

Synapse runs a local reader for an Obsidian-compatible Markdown curriculum. The implementation status records which features are available.

Install Node.js 22.18 or newer and pnpm 11. Run `pnpm install` and `pnpm dev`, then open http://127.0.0.1:5173. A checkout without a vault configuration opens the isolated sample in `.local/vault`. The Learning Path displays the active vault path, Markdown file count, and edit mode.

For a single local process, run `pnpm build` and `pnpm start` after the sample has been initialized. Open http://127.0.0.1:4317.

To read your own vault, copy `synapse.config.example.json` to `synapse.config.json`. Set `vaultPath` to the directory containing the curriculum and choose a separate `dataDir`. Keep `allowVaultWrites` false. Synapse stores SQLite state in `dataDir/state.db`. Give each vault its own data directory. Open any note’s **Properties** section to inspect its original frontmatter, including custom fields.

See [Development](DEVELOPMENT.md), [Testing](TESTING.md) and [Implementation status](IMPLEMENTATION_STATUS.md).

For an isolated editing trial, point the config at a disposable vault and set `allowVaultWrites` to true. Topic pages then expose source editing, status actions, and saved file versions. The first save to an existing file stores its previous bytes under the application data directory.

## Everyday use

Open the dashboard to resume study. The learning path, graph and list share the same Markdown index. Use the topic header to start a timer or choose a review date. In Review, press Space to reveal the next section. Statistics uses the configured local midnight and a ten-minute threshold. The library previews notebooks without running their code.

Settings shows the current vault, access mode, attachment locations and local database backup action. Reading preferences and unsaved editor drafts are local to the browser profile and origin. Use the same host and port when returning to a draft. See [Operations](docs/OPERATIONS.md) for recovery.
