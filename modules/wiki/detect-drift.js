// Canonical implementation lives in ./detect-drift.ts (Node >=22 strips erasable TS types natively).
// This shim preserves backwards-compatibility for callers importing or invoking detect-drift.js.
export * from "./detect-drift.ts";
