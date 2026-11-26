import type { PluginHookAgent, PluginHookContext } from "@getpaseo/plugin/server";

type PaseoApi = PluginHookContext["paseo"];

const SCHEDULE_ID_LABEL = "paseo.schedule-id";
const AGENT_PAGE_SIZE = 100;
const ACTIVE_STATUSES = new Set(["running", "initializing"]);

/** Minimal agent projection needed to select stale schedule workspaces. */
export interface ScheduleAgentSummary {
  readonly workspaceId?: string | null;
  readonly status: string;
  readonly labels?: Readonly<Record<string, string>> | null;
  readonly archivedAt?: string | null;
}

/**
 * Selects older workspace IDs belonging exclusively to `scheduleId` that are
 * safe to archive when `currentWorkspaceId` is created.
 */
export function selectOldScheduleWorkspaces(
  agents: readonly ScheduleAgentSummary[],
  scheduleId: string,
  currentWorkspaceId: string,
): string[] {
  if (!scheduleId || !currentWorkspaceId) {
    return [];
  }

  const byWorkspace = new Map<string, ScheduleAgentSummary[]>();
  for (const agent of agents) {
    if (!agent.workspaceId || agent.archivedAt != null) {
      continue;
    }
    const existing = byWorkspace.get(agent.workspaceId);
    if (existing) {
      existing.push(agent);
    } else {
      byWorkspace.set(agent.workspaceId, [agent]);
    }
  }

  const staleWorkspaceIds: string[] = [];
  for (const [workspaceId, workspaceAgents] of byWorkspace.entries()) {
    if (workspaceId === currentWorkspaceId) {
      continue;
    }
    const hasTargetSchedule = workspaceAgents.some(
      (entry) => entry.labels?.[SCHEDULE_ID_LABEL] === scheduleId,
    );
    if (!hasTargetSchedule) {
      continue;
    }
    // Preserve workspaces where the user opened a manual/different-schedule agent tab.
    const hasForeignAgent = workspaceAgents.some(
      (entry) => entry.labels?.[SCHEDULE_ID_LABEL] !== scheduleId,
    );
    if (hasForeignAgent) {
      continue;
    }
    // Never interrupt an earlier run that is still executing or starting up.
    const hasActiveAgent = workspaceAgents.some((entry) =>
      ACTIVE_STATUSES.has(entry.status),
    );
    if (hasActiveAgent) {
      continue;
    }
    staleWorkspaceIds.push(workspaceId);
  }

  return staleWorkspaceIds.sort();
}

/** Collects all visible, non-archived agents across daemon pagination pages. */
async function listVisibleActiveAgents(paseo: PaseoApi): Promise<ScheduleAgentSummary[]> {
  const agents: ScheduleAgentSummary[] = [];
  let cursor: string | undefined;

  while (true) {
    const page = await paseo.agents.list({
      filter: { includeArchived: false },
      page: cursor ? { limit: AGENT_PAGE_SIZE, cursor } : { limit: AGENT_PAGE_SIZE },
    });
    for (const entry of page.entries) {
      agents.push(entry.agent);
    }
    const nextCursor = page.pageInfo?.nextCursor ?? undefined;
    if (!page.pageInfo?.hasMore || !nextCursor || nextCursor === cursor) {
      break;
    }
    cursor = nextCursor;
  }

  return agents;
}

/**
 * When a top-level scheduled agent is created, archives older idle workspaces
 * from the same `paseo.schedule-id` so only the latest workspace stays active.
 */
export async function archiveOldScheduleWorkspaces(
  agent: Pick<PluginHookAgent, "id" | "workspaceId" | "parentAgentId" | "background">,
  paseo: PaseoApi,
): Promise<void> {
  if (agent.background || !agent.workspaceId || agent.parentAgentId) {
    return;
  }

  const refreshed = await paseo.agents.ref(agent.id).refresh();
  const scheduleId = refreshed?.agent.labels?.[SCHEDULE_ID_LABEL]?.trim();
  if (!scheduleId) {
    return;
  }

  const allAgents = await listVisibleActiveAgents(paseo);
  const staleWorkspaceIds = selectOldScheduleWorkspaces(
    allAgents,
    scheduleId,
    agent.workspaceId,
  );

  for (const workspaceId of staleWorkspaceIds) {
    try {
      const result = await paseo.workspaces.archive(workspaceId);
      if (result.error) {
        console.error(
          `[schedule-keep-latest-workspace] failed to archive old workspace ${workspaceId} for schedule ${scheduleId}: ${result.error}`,
        );
      } else {
        console.log(
          `[schedule-keep-latest-workspace] archived old workspace ${workspaceId} for schedule ${scheduleId}`,
        );
      }
    } catch (error) {
      console.error(
        `[schedule-keep-latest-workspace] error archiving old workspace ${workspaceId} for schedule ${scheduleId}:`,
        error,
      );
    }
  }
}
