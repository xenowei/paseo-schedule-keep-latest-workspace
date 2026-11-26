import type { PluginServerContext } from "@getpaseo/plugin/server";
import { archiveOldScheduleWorkspaces } from "./server/archive-old-schedule-workspaces";

/** Registers the daemon-side lifecycle hook that keeps only one workspace per schedule. */
export default function contribute(server: PluginServerContext) {
  const remove = server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
    await archiveOldScheduleWorkspaces(agent, paseo);
  });
  console.log("[schedule-keep-latest-workspace] registered agent.create.after hook");
  return () => {
    remove();
  };
}
