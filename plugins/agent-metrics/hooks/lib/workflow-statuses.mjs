/**
 * The `status:` values a QA workflow state file (`.workflow/<TICKET>/state.yaml`) carries while its run is
 * still standing somewhere. The hook uses them to find the ticket a sub-agent launch belongs to.
 *
 * Copied from `LIVE_STATUSES` in the QA pipeline's `scripts/workflow-state.mjs`, because a plugin cannot
 * import from the project it is installed in. `scripts/__tests__/workflow-state.test.mjs` in the
 * ai-toolkit repository asserts the two lists stay equal.
 */
export const LIVE_STATUSES = ["in_progress", "paused", "escalated", "blocked"];
