/**
 * Hive commit trigger — an out-of-band hook between the memory-write path and
 * Guardrails' HiveCommitQueue (Phase 2c).
 *
 * The memory writers in workspace.ts / memory-store.ts call
 * `hiveCommitTriggered()` only AFTER a mutation has landed on disk, and never
 * for reads or failed writes (a write that throws never reaches the call).
 * index.ts wires the hook once via
 * `setHiveCommitTrigger(() => guardrails.markHiveChanged())` so the debounced
 * git auto-commit queue sees every real memory change.
 */
let notify: () => void = () => {};

/** Wire the real mark-changed callback (index.ts at boot; tests may spy). */
export function setHiveCommitTrigger(fn: () => void): void {
  notify = fn;
}

/** Called by the memory writers after a successful write. */
export function hiveCommitTriggered(): void {
  notify();
}
