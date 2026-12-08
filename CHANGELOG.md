# Changelog

Every version of Heavy Lane, newest first. Fixes that come from feedback
(GitHub issues) are listed here with the issue number.

## 0.1.0 - 8 Dec 2026

First release.

- `run`: one shared lane for heavy jobs on the whole PC. Jobs queue in order with
  ticket files; tickets of runs that died are cleared by process ID and start time.
- Waits for heavy jobs started outside the lane (`next build`, `vitest run`, `tsc`,
  `ffmpeg`), found by command line. Dev servers and watch modes are ignored, and an
  outside job whose CPU time has not moved for 5 minutes is treated as stuck and no
  longer waited for (it is left running; its memory still counts at the gate).
- Admission gate on **commit headroom** (what Windows can still promise), not free RAM.
- Ledger: measures the private memory of the job's whole process tree every 2 seconds
  and asks for that peak + 20% next time. Unknown jobs are assumed to need 3 GB.
- Ratchet retries: up to 3 retries after a memory crash, asking for 25% more each
  time and raising the Node.js heap cap after a heap crash. Real errors are never retried.
- Jobs run at below-normal priority with a Node.js heap cap (unless `NODE_OPTIONS` sets one).
- A lane run inside a laned job passes straight through (no waiting for itself).
- `status`: commit headroom, the queue, outside heavy jobs, biggest memory users and
  plain-English suggestions. Never closes, kills or pauses anything.
- `ledger`: what the lane has learned. `selftest`: 16 checks in a temporary folder.
- Claude Code skill (`SKILL.md`) and a `heavy-lane.cmd` shortcut.
