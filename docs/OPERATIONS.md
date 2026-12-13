# Local operations

Use a separate data directory for each vault. Set `SYNAPSE_CONFIG` to an absolute JSON configuration file to override the normal configuration. Keep the application bound to loopback. Run one server per data directory. After changing configuration, restart Synapse.

## Backup and recovery

1. In Settings choose **Back up database**. The resulting SQLite snapshot lives in `dataDir/backups/database`. It includes study state, review history and file references. Back up the entire data directory and vault separately to preserve managed files and Markdown.
2. To restore, stop Synapse. Preserve the current data directory intact. Copy the full saved data directory to a fresh location. If using a database snapshot, place it there as `state.db` without any older SQLite sidecars. Keep the same canonical vault path.
3. Set `dataDir` to the restored location in a separate configuration with writes disabled. Start with that configuration, check Statistics, Review and attachment availability, then retain the previous directory until verification is complete. A database restore cannot undo Markdown edits.
4. For a single Markdown file, inspect File history and compare the saved version before using restore. A conflicting external save requires a new comparison. If a journal entry needs attention, preserve both versions and inspect Vault Health.

Editor drafts use IndexedDB. They can contain private text. Recovery offers saved drafts for the same vault path and file. Restoring opens a draft for comparison and requires an explicit save. Discard old recovery entries after verifying the file. Clearing browser site data removes drafts.

## Attachment roots

Add an approved directory in the configuration file and restart. Choose a unique root identifier. For example, use the following fragment with a directory you control.

```json
{"attachments":{"extraRoots":[{"id":"papers","path":"~/Documents/Papers"}]}}
```

Removing a reference leaves the original in place. The server reconciles unreferenced managed copies on startup and expires trash after 30 days.

## Optional systemd user service

Build first. Save a unit under `~/.config/systemd/user/synapse.service` with paths adjusted to your checkout and Node installation.

```ini
[Unit]
Description=Synapse local learning workspace
[Service]
WorkingDirectory=%h/Synapse
ExecStart=/usr/bin/node node_modules/tsx/dist/cli.mjs apps/server/src/main.ts
Restart=on-failure
[Install]
WantedBy=default.target
```

Use `systemctl --user daemon-reload` and `systemctl --user start synapse`. Check startup errors with `journalctl --user -u synapse`. Stop with `systemctl --user stop synapse` before recovery.
