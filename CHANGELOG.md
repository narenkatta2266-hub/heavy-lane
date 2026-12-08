# Changelog

Every version of Heavy Lane, newest first. Fixes that come from feedback
(GitHub issues) are listed here with the issue number.

## 0.1.1 - 8 Dec 2026

Fixes from the first real-world report (a Next.js 16 build on an 8 GB laptop, which
passed through the lane on the first try after crashing 4 times without it).

- **Special characters kept.** When the lane's output went to a pipe or a file (Git Bash,
  `> file`), characters such as the check marks build tools print turned into `?`.
  Windows PowerShell 5.1 picks its output encoding when it starts, so the lane now writes
  UTF-8 itself in that case.
- **Closer memory checks.** The job's memory is now measured every second, reading only its
  own processes. The slow full process list (seconds on a busy PC) is only used to look
  for new workers: every 2 s for the first 30 s, then every 5 s. The largest gap between
  checks is saved in the ledger.
- **More careful learning.** Learned jobs now ask for at least 1.5 GB. Until a job has had 3
  good runs measured at least every 5 s, it asks for up to double its peak (capped at the
  3 GB an unknown job gets); after that, peak + 20% as before. `ledger` shows the count.
- **Ledger lock.** Two runs finishing at the same moment can no longer overwrite each
  other's ledger update. The lock file removes itself, even if a run is killed.
- **Commands run exactly as typed.** The job is no longer wrapped in brackets for
  `cmd`; its output is saved by the lane instead (errors go to a separate `.err.log`). A
  command with its own unbalanced `)` now works.
- A lane run inside a laned job passes its output straight through, unchanged.
- `selftest`: 19 checks (new: learning rule, ledger lock, brackets, special characters).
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
