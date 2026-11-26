# 定时任务单工作区保留 (Schedule Keep Latest Workspace)

[English README](README.md)

一个轻量的纯服务端 [Paseo](https://paseo.sh) 插件，用于让每个 Paseo 定时任务始终只保留最新一个活跃工作区。每当定时任务触发并创建新工作区时，同一 `paseo.schedule-id` 下更早的空闲工作区会被自动归档，保持侧边栏整洁。

## 特性

- **自动归档旧工作区**：在 Paseo daemon 子进程中监听 `agent.create.after` 钩子，新工作区创建时自动归档同任务的旧工作区。
- **零 Token 消耗**：完全基于本地 Node.js 与 Paseo SDK IPC 调用执行，不调用大模型，也不会在会话中产生额外提示词或工具调用。
- **多重安全保护**：
  - 仅归档工作区内所有可见活跃智能体都带有同一 `paseo.schedule-id` 标签的旧工作区。
  - 若旧工作区中仍有 `running` 或 `initializing` 状态的智能体，自动跳过以避免中断重叠执行。
  - 若用户在旧工作区中手动开启了其他对话或混有其他任务的智能体，自动跳过。
  - 自动忽略后台辅助智能体（background）和子智能体。

## 使用前提

- Paseo `>=0.17.4`，且已在 **Settings -> Plugins** 中启用插件。
- 对于需要保留最新一次执行结果的工作区，请在对应定时任务设置中关闭 **Archive on finish（完成后自动归档）**。

## 安装

直接从 GitHub 仓库安装：

```bash
paseo plugin add git:xenowei/paseo-schedule-keep-latest-workspace
```

上架 Paseo 官方插件库后，也可直接使用简短名称安装：

```bash
paseo plugin add xenowei/schedule-keep-latest-workspace
```

## 本地开发与测试

```bash
npm install
npm run typecheck
npm test
```

## 开源协议

[MIT](LICENSE)
