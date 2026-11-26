import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  archiveOldScheduleWorkspaces,
  selectOldScheduleWorkspaces,
} from "./archive-old-schedule-workspaces.ts";

describe("selectOldScheduleWorkspaces", () => {
  it("archives older idle/closed/error workspaces of the same schedule and skips current", () => {
    const agents = [
      { workspaceId: "wks_new", status: "running", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_old_idle", status: "idle", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_old_closed", status: "closed", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_old_error", status: "error", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_other_sched", status: "idle", labels: { "paseo.schedule-id": "sched-b" } },
      { workspaceId: "wks_manual", status: "idle", labels: {} },
    ];

    assert.deepEqual(
      selectOldScheduleWorkspaces(agents, "sched-a", "wks_new"),
      ["wks_old_closed", "wks_old_error", "wks_old_idle"],
    );
  });

  it("skips older workspaces that still have a running or initializing agent", () => {
    const agents = [
      { workspaceId: "wks_new", status: "running", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_still_running", status: "running", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_still_init", status: "initializing", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_done", status: "idle", labels: { "paseo.schedule-id": "sched-a" } },
    ];

    assert.deepEqual(
      selectOldScheduleWorkspaces(agents, "sched-a", "wks_new"),
      ["wks_done"],
    );
  });

  it("skips older workspaces shared with a manual or foreign agent", () => {
    const agents = [
      { workspaceId: "wks_new", status: "running", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_mixed", status: "idle", labels: { "paseo.schedule-id": "sched-a" } },
      { workspaceId: "wks_mixed", status: "idle", labels: {} },
      { workspaceId: "wks_pure_old", status: "idle", labels: { "paseo.schedule-id": "sched-a" } },
    ];

    assert.deepEqual(
      selectOldScheduleWorkspaces(agents, "sched-a", "wks_new"),
      ["wks_pure_old"],
    );
  });

  it("ignores agents without workspaceId or already archived", () => {
    const agents = [
      { workspaceId: undefined, status: "idle", labels: { "paseo.schedule-id": "sched-a" } },
      {
        workspaceId: "wks_archived_agent",
        status: "closed",
        archivedAt: "2026-11-26T10:00:00Z",
        labels: { "paseo.schedule-id": "sched-a" },
      },
      { workspaceId: "wks_new", status: "running", labels: { "paseo.schedule-id": "sched-a" } },
    ];

    assert.deepEqual(selectOldScheduleWorkspaces(agents, "sched-a", "wks_new"), []);
  });
});

describe("archiveOldScheduleWorkspaces", () => {
  it("skips background, child, missing-workspace, and non-schedule agents without calling list", async () => {
    let listCalled = false;
    const mockPaseo = {
      agents: {
        ref: () => ({
          refresh: async () => ({ agent: { labels: {} }, project: null }),
        }),
        list: async () => {
          listCalled = true;
          return { entries: [], pageInfo: { hasMore: false, nextCursor: null, prevCursor: null } };
        },
      },
      workspaces: {
        archive: async () => {
          throw new Error("should not archive");
        },
      },
    };

    await archiveOldScheduleWorkspaces(
      { id: "a1", workspaceId: "w1", parentAgentId: null, background: true },
      mockPaseo,
    );
    await archiveOldScheduleWorkspaces(
      { id: "a2", workspaceId: null, parentAgentId: null, background: false },
      mockPaseo,
    );
    await archiveOldScheduleWorkspaces(
      { id: "a3", workspaceId: "w1", parentAgentId: "parent-1", background: false },
      mockPaseo,
    );
    await archiveOldScheduleWorkspaces(
      { id: "a4", workspaceId: "w1", parentAgentId: null, background: false },
      mockPaseo,
    );

    assert.equal(listCalled, false);
  });

  it("paginates agents.list and isolates per-workspace archive failures", async () => {
    const archived = [];
    const listCalls = [];

    const mockPaseo = {
      agents: {
        ref: (id) => ({
          refresh: async () => ({
            agent: {
              id,
              labels: { "paseo.schedule-id": "sched-1" },
            },
            project: null,
          }),
        }),
        list: async (opts) => {
          listCalls.push(opts);
          if (!opts?.page?.cursor) {
            return {
              entries: [
                {
                  agent: {
                    id: "cur",
                    workspaceId: "wks_cur",
                    status: "running",
                    labels: { "paseo.schedule-id": "sched-1" },
                  },
                },
                {
                  agent: {
                    id: "old1",
                    workspaceId: "wks_old_1",
                    status: "idle",
                    labels: { "paseo.schedule-id": "sched-1" },
                  },
                },
              ],
              pageInfo: { hasMore: true, nextCursor: "page-2", prevCursor: null },
            };
          }
          return {
            entries: [
              {
                agent: {
                  id: "old2",
                  workspaceId: "wks_old_2",
                  status: "closed",
                  labels: { "paseo.schedule-id": "sched-1" },
                },
              },
            ],
            pageInfo: { hasMore: false, nextCursor: null, prevCursor: "page-2" },
          };
        },
      },
      workspaces: {
        archive: async (workspaceId) => {
          archived.push(workspaceId);
          if (workspaceId === "wks_old_1") {
            throw new Error("simulated failure");
          }
          return { requestId: "req-1", workspaceId, archivedAt: "2026-11-26T10:30:00Z", error: null };
        },
      },
    };

    const originalError = console.error;
    const originalLog = console.log;
    console.error = () => {};
    console.log = () => {};
    try {
      await archiveOldScheduleWorkspaces(
        { id: "cur", workspaceId: "wks_cur", parentAgentId: null, background: false },
        mockPaseo,
      );
    } finally {
      console.error = originalError;
      console.log = originalLog;
    }

    assert.equal(listCalls.length, 2);
    assert.deepEqual(listCalls[0].filter, { includeArchived: false });
    assert.deepEqual(archived, ["wks_old_1", "wks_old_2"]);
  });
});
