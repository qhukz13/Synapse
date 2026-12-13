# Development

`pnpm dev` starts Fastify on loopback port 4317 and Vite on port 5173. Vite proxies the API and event stream. The pure parser and curriculum model live under `packages/core`.

The example config defaults to an isolated sample vault and private state under `.local`. Use `SYNAPSE_CONFIG` to select a separate config file for an integration run. Vault paths and application data directories must be disjoint.

SQLite creates a backup under `dataDir/backups/database` before upgrading existing state. Stop Synapse before restoring or replacing database files. Keep a copy of the current data directory, including SQLite sidecars, before attempting recovery. The reader has no vault restore interface yet.

Vault writes require `allowVaultWrites: true` and an explicit editor save or status action. Use a disposable vault for write testing. For replacements on Linux, the coordinator uses util-linux `exch` when installed to retain and check the displaced file. The fallback uses a final hash check followed by atomic rename. An unrelated process can still intervene between the check and rename on the fallback path.

Each replacement backs up the prior bytes and records a journal entry. Inspect flagged recovery items in Vault Health before making further edits to the affected files. Keep the vault and the full application data directory when investigating a failed write.

The source editor uses one IndexedDB record per editing instance. Records are scoped to the canonical vault path and relative Markdown path. Restoring a stale record presents the disk version for comparison. A successful three-way line merge updates the local editor only. The next explicit save still requires the current disk hash. Overlapping edits require manual resolution. The property endpoint handles one existing scalar or list at a time and uses the write coordinator's expected-value check. Status has its own vocabulary and confirmation rules.

See [Operations](docs/OPERATIONS.md) for a database recovery drill, managed storage and local startup.
