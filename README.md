# Schedule Keep Latest Workspace

[简体中文说明](README.zh-CN.md)

A lightweight, server-only [Paseo](https://paseo.sh) plugin that keeps at most one active workspace per Paseo schedule. Whenever a scheduled run creates a new workspace, older idle workspaces belonging to the same `paseo.schedule-id` are archived automatically.

## Features

- **Automatic cleanup**: Listens to the `agent.create.after` hook inside the Paseo daemon subprocess and archives older workspaces for the same schedule immediately when a new run starts.
- **Zero token cost**: Runs purely on local Node.js / Paseo SDK IPC calls without invoking any model or writing into agent conversations.
- **Safety guards**:
  - Only archives workspaces whose visible active agents all carry the matching `paseo.schedule-id` label.
  - Skips any workspace containing a `running` or `initializing` agent so overlapping runs are never interrupted.
  - Skips workspaces where a user opened another manual or different-schedule agent tab.
  - Ignores background helpers and child subagents.

## Requirements

- Paseo `>=0.17.4` with plugins enabled (`Settings -> Plugins -> Enable plugins`).
- Disable **Archive on finish** on schedules whose latest run workspace you want to keep visible in the sidebar.

## Installation

Install directly from GitHub:

```bash
paseo plugin add git:xenowei/paseo-schedule-keep-latest-workspace
```

Or install from the Paseo plugin registry once listed:

```bash
paseo plugin add xenowei/schedule-keep-latest-workspace
```

## Development and Testing

```bash
npm install
npm run typecheck
npm test
```

## License

[MIT](LICENSE)
