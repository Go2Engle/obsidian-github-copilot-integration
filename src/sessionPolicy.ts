import * as path from 'path';
import type { PermissionHandler } from '@microsoft/copilot-sdk';

// Interim session policy (ADR 0009): no tool runs until the tool-permissions
// approval dialog exists, and sessions run in an empty, plugin-owned directory.

/** Plugin id from manifest.json; fixes the folder name in ADR 0009's paths. */
export const PLUGIN_ID = 'copilot-agents';

export const TOOL_DENIED_FEEDBACK =
  'Tools are not available in this Obsidian plugin. Answer without running tools, ' +
  'and tell the user if the request needs a tool.';

/** Rejects every tool permission request. Replaced by the approval dialog later. */
export const denyAllTools: PermissionHandler = () => ({
  kind: 'reject',
  feedback: TOOL_DENIED_FEEDBACK,
});

export interface WorkspaceDirectoryInput {
  platform: string;
  env: Record<string, string | undefined>;
  homedir: string;
}

/** Absolute path of the plugin-owned working directory for the CLI and its sessions. */
export function getWorkspaceDirectory({ platform, env, homedir }: WorkspaceDirectoryInput): string {
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.win32.join(homedir, 'AppData', 'Local');
    return path.win32.join(localAppData, PLUGIN_ID, 'workspace');
  }

  if (platform === 'darwin') {
    return path.posix.join(homedir, 'Library', 'Application Support', PLUGIN_ID, 'workspace');
  }

  const stateHome = env.XDG_STATE_HOME && path.posix.isAbsolute(env.XDG_STATE_HOME)
    ? env.XDG_STATE_HOME
    : path.posix.join(homedir, '.local', 'state');
  return path.posix.join(stateHome, PLUGIN_ID, 'workspace');
}
