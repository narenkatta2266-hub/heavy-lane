---
name: heavy-lane
description: Run heavy commands on a low-memory Windows PC through one shared queue ("lane") so they take turns, wait until Windows has memory to give, learn how much each job needs, and retry by themselves after an out-of-memory crash. Use this before running any heavy job on Windows - next build, vite build, webpack, vitest run, jest, playwright, tsc, docker build, ffmpeg, large npm/pnpm installs - and especially when several Claude sessions or worktrees share one PC. Also use it when a build or test run crashed with "subprocess crashed", "failed to receive message", "JavaScript heap out of memory", "ENOMEM" or "paging file is too small", or when the user says the PC is slow, out of memory, or builds keep crashing.
---

# Heavy Lane

One lane for heavy jobs on the whole PC. Think of a one-lane bridge: only one heavy
truck crosses at a time, a toll gate checks there is room, and the gatekeeper
remembers each truck's weight.

The script is `heavy-lane.ps1`, in the same folder as this file. It needs only
Windows PowerShell 5.1, which every Windows 10/11 PC has.

## Why it exists

On Windows the limit that crashes builds is **commit memory** (what Windows has
promised to programs, RAM plus page file), not free RAM. Free RAM can look tiny
while there is room, or look fine while commit is nearly full. When commit runs
out, Windows refuses new memory and a build dies with errors like "Node.js
subprocess crashed" or "failed to receive message". Two builds at once on an
8 GB PC is the classic way to get there.

## How to run a heavy command

Run it through the lane instead of directly, from the project folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\heavy-lane\heavy-lane.ps1" run -Name <project>-build -- npx next build
```

From Git Bash the same works with a quoted path:

```bash
powershell -NoProfile -ExecutionPolicy Bypass -File "$USERPROFILE/.claude/skills/heavy-lane/heavy-lane.ps1" run -Name myapp-test -- npx vitest run
```

**Run it in the background** (`run_in_background: true`). Waiting for the lane plus
the job itself can easily take longer than a tool call's time limit, and a
timed-out call would cut the job off. You are told when it finishes.

Guidelines:

- **Name jobs the same way every time** (`<project>-build`, `<project>-test`,
  `<project>-typecheck`). The name is how the lane remembers how much memory the
  job needs, so a stable name makes the next run start sooner and safer.
- For a command with tricky quoting, pass it as one string: `-Cmd "npm run build && npm run export"`.
- Light commands (git, lint on one file, `ls`, a dev server) do not need the lane.
  Dev servers and watch modes run all day, so never put them in the lane.
- The job's output is shown live and also saved under `%LOCALAPPDATA%\heavy-lane\logs`.

## What the exit code means

| Exit code | Meaning | What to do |
|---|---|---|
| 0 | The job succeeded. | Carry on. |
| the job's own code | The job failed with a real error (type error, failing test...). It was **not** retried. | Fix the error like normal. |
| the job's own code, after "retries are used up" | It kept running out of memory. | Run `status` and pass its suggestions to the user. |
| 75 | Waited too long for the lane or for memory. Nothing was run. | Run `status`, tell the user what holds memory, try again later or with `-MaxWaitMinutes 90`. |
| 64 | Usage mistake. | Check the command. |

If the script itself is missing or errors out (not the job), run the command
directly as you would have without the lane, and mention it to the user.

## Other commands

- `heavy-lane.ps1 status` - commit headroom, who holds the lane, who is waiting,
  heavy jobs started outside the lane, the biggest memory users, and plain-English
  suggestions. Use it when the user asks why the PC is slow or a build crashed.
- `heavy-lane.ps1 ledger` - what the lane has learned about each job.
- `heavy-lane.ps1 selftest` - checks that everything works on this PC (about a minute).

## Rules the lane keeps (and you should too)

- **Never close, kill or pause other programs** to make room, not even to get a
  build through. `status` only suggests; pass its suggestions to the user in plain
  words and let them decide.
- Do not use `-IgnoreOthers` unless the user asks; it skips waiting for heavy jobs
  that other sessions started outside the lane.
- A laned job that calls the lane again (a build script that runs another laned
  command) passes straight through, so nesting is safe.

## How it works (short)

1. **Queue.** Each run takes a ticket file in `%LOCALAPPDATA%\heavy-lane\queue`.
   Oldest live ticket goes first. Tickets of runs that died are cleared by checking
   the process ID and its start time. It also waits for heavy jobs started without
   the lane (`next build`, `vitest run`, `tsc`, `ffmpeg`), found by command line.
2. **Gate.** The job starts only when commit headroom is at least what it needs plus 0.5 GB.
3. **Ledger.** While the job runs, the private memory of its whole process tree is
   measured every second. For the first runs it asks for up to double that peak (at
   least 1.5 GB); after 3 good runs, the peak plus 20%. Unknown jobs
   are assumed to need 3 GB.
4. **Ratchet retries.** If the job dies of memory (it looks for "subprocess crashed",
   "failed to receive message", "heap out of memory", "ENOMEM" and similar), it waits
   for more room and retries, up to 3 times, asking for 25% more each time and
   raising Node's heap cap after a heap crash. Real errors are never retried.
5. **Gentle.** The job runs at below-normal priority, with a Node.js heap cap
   (`--max-old-space-size`) unless `NODE_OPTIONS` already sets one.

Heavy Lane method, designed by Claude (Opus 5.5) for Naren, 8 Dec 2026.
