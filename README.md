# Heavy Lane

**One lane for heavy jobs on a low-memory Windows PC.**

Builds, test runs and video renders that crash with "out of memory" on a busy
Windows laptop, even when Task Manager says there is memory free? Heavy Lane makes
heavy jobs take turns, waits until Windows really has room, learns how much each
job needs, and retries by itself when a job dies of memory.

It is one PowerShell script. Nothing to install, no admin rights, no background
service. It works with Windows PowerShell 5.1, which every Windows 10 and 11 PC has.

> Heavy Lane method, designed by Claude (Opus 5.5) for Naren, 8 Dec 2026.

---

## The idea in one picture

Think of a one-lane bridge.

- **Only one heavy truck crosses at a time.** Heavy jobs queue up and go in order.
- **A toll gate checks there is room** before a truck drives on.
- **The gatekeeper remembers each truck's weight**, so next time it knows how much
  room to wait for.
- **If a truck breaks down from overload, it is towed back and tries again** once
  there is more room. A truck with a flat tyre (a real bug) is not sent again.
- **Nobody else's car is ever pushed off the road.** Heavy Lane never closes,
  kills or pauses your other programs. It only suggests.

## Why "free RAM" is the wrong number

Windows has two kinds of memory numbers:

- **Free RAM**: the chips that are empty right now. Windows keeps this low on
  purpose and squeezes idle programs into the page file, so it often looks scary
  when nothing is wrong.
- **Commit memory**: everything Windows has *promised* to programs, which must fit
  in RAM plus the page file. This is the real limit. When it is full, Windows says
  "no" to the next program that asks for memory, and that program crashes.

A real example from the PC this was built on (7.7 GB of RAM): free RAM was 0.8 GB,
but idle dev servers had already been squeezed down to almost nothing. What had run
out was commit memory: 26.0 of 31.7 GB promised. The biggest holders were not the
build at all: an audio driver service with a leak (2.5 GB), a phone-sync app
(0.9 GB), several AI coding sessions, and two other builds that started at the
same moment. A Next.js build then crashed four times with:

```
Node.js subprocess crashed while evaluating loaders: failed to receive message
```

Heavy Lane watches commit headroom (the promise Windows can still make), not free RAM.

## What it does

1. **Queue.** Each heavy job takes a ticket (a small file in
   `%LOCALAPPDATA%\heavy-lane\queue`). The oldest ticket goes first. If a job's
   window was closed or it crashed, its ticket is cleared automatically. It also
   notices heavy jobs that were started *without* the lane (`next build`,
   `vitest run`, `tsc`, `ffmpeg`) and waits for them too, unless one has used no CPU for 5 minutes (then it looks stuck, and the lane stops waiting for it).
2. **Gate on commit headroom.** A job starts only when Windows can still promise
   what the job needs plus 0.5 GB to spare.
3. **Ledger.** While a job runs, Heavy Lane measures the memory of the job *and
   every process it starts* every second, and remembers the peak. A job it has never
   seen is assumed to need 3 GB. For its first few runs it stays careful (up to double
   the peak it measured, and at least 1.5 GB), because a busy PC can hide short peaks.
   After 3 good, closely measured runs it trusts the number and waits for the peak plus 20%.
4. **Ratchet retries.** If the job dies of memory (it recognises messages like
   "subprocess crashed", "failed to receive message", "JavaScript heap out of
   memory", "ENOMEM", "paging file is too small"), it waits for more room and tries
   again, up to 3 times, asking for 25% more each time. Real errors (type errors,
   failing tests, missing files) are never retried. Tools with a cache, such as
   Next.js with Turbopack, pick up where they left off.
5. **Gentle.** The job runs at below-normal priority, so your mouse and windows
   stay responsive. Node.js gets a heap cap (`--max-old-space-size`, a quarter of
   your RAM, between 2 and 4 GB) unless you set one yourself; after a heap crash
   the cap is raised and remembered.
6. **Hands off.** It never closes, kills or pauses anything. `status` tells you in
   plain English what is holding memory and what you could close.

## Install

1. Download this repository (green **Code** button, then **Download ZIP**) and
   unzip it, or clone it:
   ```powershell
   git clone https://github.com/narenkatta2266-hub/heavy-lane.git
   ```
2. Check it works on your PC:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\heavy-lane\heavy-lane.ps1 selftest
   ```
   You should see `All 19 checks passed`.

`-ExecutionPolicy Bypass` only applies to that one command; it does not change
your PC's settings. You can also use `heavy-lane.cmd`, which does the same thing
for you: `heavy-lane.cmd status`.

### Use it with Claude Code (or another AI coding agent)

Heavy Lane works best when **every** heavy job on the PC goes through it, including
the ones your AI agents start. It ships as a Claude Code skill:

```powershell
git clone https://github.com/narenkatta2266-hub/heavy-lane.git "$env:USERPROFILE\.claude\skills\heavy-lane"
```

Then add one line to your `CLAUDE.md` (in `%USERPROFILE%\.claude\`) so every session
uses it:

```
Run heavy commands (builds, full test runs, tsc, ffmpeg) through the heavy-lane skill, in the background. If the script is missing or errors, run the command directly.
```

## Use it

Run a heavy command through the lane, from your project folder. Put the command
after `--`. (Use the full path to `heavy-lane.cmd`, or add its folder to your PATH.)

```powershell
heavy-lane.cmd run -Name myapp-build -- npx next build
heavy-lane.cmd run -Name myapp-test -- npx vitest run
heavy-lane.cmd run -Name intro-video -- ffmpeg -i input.mov -c:v libx264 output.mp4
```

Or pass the whole command as one string with `-Cmd` (handy for `&&` or tricky quotes):

```powershell
heavy-lane.cmd run -Name myapp-release -Cmd "npm run build && npm run export"
```

Give each job a short name and **use the same name every time**: that is how the
lane remembers how much memory it needs.

See what is going on:

```powershell
heavy-lane.cmd status
```

```
Commit memory (what Windows has promised to programs): 13.1 GB used of 16.0 GB (82%).
Room for new work (commit headroom): 2.9 GB
Free RAM: 0.6 GB of 8.0 GB. (Free RAM is not the limit that crashes builds; commit headroom is.)

Lane: busy. 'shop-build' is running (for 2m 10s).
  waiting #1: 'blog-test' (waiting 1m 5s, needs 1.8 GB)

Biggest memory users (private memory, which is what counts against commit):
    2.4 GB  chrome (31 processes)
    1.9 GB  node (12 processes)
    1.1 GB  Teams
    ...

Suggestions (Heavy Lane never closes anything itself):
  - Your browser (chrome) holds 2.4 GB. Closing tabs you do not need helps.
  - 12 Node.js processes hold 1.9 GB (dev servers, watchers, tools). Stop the dev servers you are not using right now.
```

See what it has learned:

```powershell
heavy-lane.cmd ledger
```

### Options for `run`

| Option | What it does | Default |
|---|---|---|
| `-Name <job>` | Name used to learn the job's memory needs | first words of the command |
| `-NeedGB <n>` | Say how much memory the job needs | learned, or 3 GB |
| `-MaxRetries <n>` | Retries after a memory crash | 3 |
| `-MaxWaitMinutes <n>` | Give up waiting after this long | 45 |
| `-RetryDelaySeconds <n>` | Pause before a retry | 20 |
| `-NoHeapCap` | Don't add a Node.js heap cap | off |
| `-IgnoreOthers` | Don't wait for heavy jobs started outside the lane | off |

### Exit codes

- **0**: the job succeeded.
- **The job's own exit code**: the job failed. If it was a real error it was not retried.
- **75**: waited longer than `-MaxWaitMinutes`; nothing was run.
- **64**: a usage mistake.

### Where it keeps its files

Everything lives in `%LOCALAPPDATA%\heavy-lane\`: the queue tickets, the ledger
(`ledger.json`) and the logs of the last 30 runs (output in `.log`, errors in `.err.log`). Delete the folder to start fresh.

## Limits (being honest)

- It only helps if heavy jobs go through it. Jobs started outside the lane are
  noticed for `next build`, `vitest run`, `tsc` and `ffmpeg` only.
- It cannot make memory appear. If one job needs more than the whole PC has, it
  will wait and then stop with exit code 75. `status` tells you what to close.
- Windows can grow its page file when it runs low, but that is slow, and a build
  can crash before it finishes growing. `status` suggests a fixed, larger page file
  when that is likely the problem.
- Windows only. Tested on Windows 11 with Windows PowerShell 5.1.

## Feedback

This is a new method, and it gets better with real-world reports.
Please [open an issue](https://github.com/narenkatta2266-hub/heavy-lane/issues/new?template=feedback.md)
and tell us:

- your PC's RAM and Windows version,
- what you ran through the lane (for example `next build` on a medium app),
- whether it helped: did the crash stop, did jobs wait sensibly, was anything confusing?

Paste the output of `heavy-lane.cmd status` if you can. It shows only program names and
memory sizes; remove any line you would rather not share.

Fixes and improvements ship as new versions, listed in [CHANGELOG.md](CHANGELOG.md).

## Credit and licence

Heavy Lane method, designed by Claude (Opus 5.5) for Naren, 8 Dec 2026.
Released under the [MIT licence](LICENSE): use it, change it, share it.
