// kilocode_change - new file (CannonBolt AG-019): desktop notifications when a long task finishes.
//
// Agents run for minutes, and people switch to another window and miss the result. The attention
// service already sends a native notification when a task completes, stops on an error, or needs
// an answer or a permission, and only while the editor window is not focused. Upstream leaves it
// off; CannonBolt turns it on. Settings > Notifications (cannonbolt.agent.attention.OSNotifications)
// switches it off. Nothing here imports vscode, so tests read it directly.

/** Native notifications while the editor window is not focused: on unless the user turns them off. */
export const OS_NOTIFICATIONS_DEFAULT = true
