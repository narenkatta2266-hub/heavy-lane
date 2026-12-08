<#
.SYNOPSIS
  Heavy Lane: one lane for heavy jobs on a low-memory Windows PC.

.DESCRIPTION
  Think of a one-lane bridge. Only one heavy truck crosses at a time, a toll
  gate checks there is room, and the gatekeeper remembers each truck's weight.

    heavy-lane status                         What is using memory, and is the lane free?
    heavy-lane run -Name <job> -- <command>   Run a heavy command through the lane.
    heavy-lane run -Name <job> -Cmd "<command line>"
    heavy-lane ledger                         What the lane has learned about each job.
    heavy-lane selftest                       Check that the lane works on this PC.

  Heavy Lane method, designed by Claude (Opus 5.5) for Naren, 8 Dec 2026.
  MIT licence. Works on Windows PowerShell 5.1, nothing to install.
#>
# Arguments are read by hand (not with a param block) so that
# "run -Name x -- <command>" works the same from PowerShell, cmd and Git Bash.
# Windows PowerShell 5.1 rejects a bare "--" in "powershell -File" otherwise.
$Action = 'help'; $Name = ''; $Cmd = ''; $NeedGB = 0.0; $MaxRetries = 3; $MaxWaitMinutes = 45
$RetryDelaySeconds = 20; $NoHeapCap = $false; $IgnoreOthers = $false; $Rest = @(); $BadArg = ''
$argv = @($args | ForEach-Object { [string]$_ })
$i = 0
if ($argv.Count -gt 0 -and $argv[0] -notmatch '^-') { $Action = $argv[0].ToLowerInvariant(); $i = 1 }
$valued = @{ name = 'Name'; cmd = 'Cmd'; needgb = 'NeedGB'; maxretries = 'MaxRetries'; maxwaitminutes = 'MaxWaitMinutes'; retrydelayseconds = 'RetryDelaySeconds' }
while ($i -lt $argv.Count) {
    $t = $argv[$i]
    if ($t -eq '--') { $Rest = @($argv | Select-Object -Skip ($i + 1)); break }
    if ($t -match '^-([A-Za-z]+)(:(.*))?$') {
        $key = $Matches[1].ToLowerInvariant()
        $inline = if ($Matches[2]) { $Matches[3] } else { $null }
        if ($key -eq 'noheapcap') { $NoHeapCap = $true; $i++; continue }
        if ($key -eq 'ignoreothers') { $IgnoreOthers = $true; $i++; continue }
        if ($valued.ContainsKey($key)) {
            if ($null -eq $inline) { $i++; if ($i -ge $argv.Count) { $BadArg = "-$($Matches[1]) needs a value"; break }; $inline = $argv[$i] }
            switch ($valued[$key]) {
                'Name' { $Name = $inline }
                'Cmd' { $Cmd = $inline }
                'NeedGB' { $NeedGB = [double]$inline }
                'MaxRetries' { $MaxRetries = [int]$inline }
                'MaxWaitMinutes' { $MaxWaitMinutes = [int]$inline }
                'RetryDelaySeconds' { $RetryDelaySeconds = [int]$inline }
            }
            $i++; continue
        }
    }
    # Anything else starts the command (PowerShell itself may have eaten the "--").
    $Rest = @($argv | Select-Object -Skip $i); break
}
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

$script:Version = '0.1.1'
$script:Credit = 'Heavy Lane method, designed by Claude (Opus 5.5) for Naren, 8 Dec 2026.'

# ---------------------------------------------------------------- settings --

$script:StateDir = if ($env:HEAVY_LANE_HOME) { $env:HEAVY_LANE_HOME } else { Join-Path $env:LOCALAPPDATA 'heavy-lane' }
$script:PollMs = if ($env:HEAVY_LANE_POLL_MS) { [int]$env:HEAVY_LANE_POLL_MS } else { 5000 }
$script:SampleMs = 1000           # how often the job's memory is measured
$script:TreeRefreshMs = 5000      # how often new worker processes are looked for (every 2 s in the first 30 s)
$script:TrustedGapS = 5           # a run whose memory checks were further apart than this does not count as "trusted"
$script:DefaultNeedGB = 3.0       # what an unknown job is assumed to need
$script:Margin = 1.2              # once trusted, ask for learned peak + 20%
$script:NewJobMargin = 2.0        # before that, ask for up to double the peak (but not more than an unknown job)
$script:TrustedRuns = 3           # good runs needed before the lane trusts its own measurements
$script:MinLearnedGB = 1.5        # a learned job never asks for less than this
$script:ReserveGB = 0.5           # always leave this much for Windows itself
$script:RatchetFactor = 1.25      # each memory crash raises the requirement by 25%
$script:HeapStartMB = 2048        # default Node.js heap cap
$script:HeapStepMB = 1024         # raise the cap by this much after a heap crash
$script:HeapMaxMB = 8192
$script:StuckMinutes = 5          # an outside heavy job with no CPU use this long is not waited for
$script:ExitWaitTimeout = 75     # exit code when the lane wait times out
$script:ExitUsage = 64            # exit code for a usage mistake

# Output that means "this died from lack of memory", not "this has a real bug".
$script:MemorySignatures = @(
    'subprocess crashed',
    'failed to receive message',
    'heap out of memory',
    'Reached heap limit',
    'Allocation failed',
    'ENOMEM',
    'out of memory',
    'Cannot allocate memory',
    'paging file is too small',
    'commitment limit',
    'STATUS_NO_MEMORY'
)
$script:HeapSignatures = @('heap out of memory', 'Reached heap limit', 'Allocation failed')
# Windows exit codes for "no memory" (0xC0000017) and "commit limit reached" (0xC000012D).
$script:MemoryExitCodes = @(-1073741801, 3221225495, -1073741523, 3221225773)

# ------------------------------------------------------------------ basics --

# When the output goes to a pipe or a file (Git Bash, "> file", another program),
# Windows PowerShell 5.1 encodes Write-Host text in the old console code page, and
# characters such as the check marks build tools print turn into "?". So in that
# case every line is written as UTF-8 straight to standard output instead.
$script:Utf8Out = $null
try {
    if ([Console]::IsOutputRedirected) {
        $script:Utf8Out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object System.Text.UTF8Encoding($false)))
        $script:Utf8Out.AutoFlush = $true
    }
} catch { $script:Utf8Out = $null }

function Write-Host {
    param([Parameter(Position = 0, ValueFromPipeline = $true)][object]$Object = '', [ConsoleColor]$ForegroundColor, [switch]$NoNewline)
    process {
        if ($script:Utf8Out) {
            if ($NoNewline) { $script:Utf8Out.Write([string]$Object) } else { $script:Utf8Out.WriteLine([string]$Object) }
        } else {
            $a = @{ Object = $Object }
            if ($PSBoundParameters.ContainsKey('ForegroundColor')) { $a['ForegroundColor'] = $ForegroundColor }
            if ($NoNewline) { $a['NoNewline'] = $true }
            Microsoft.PowerShell.Utility\Write-Host @a
        }
    }
}

function Write-Lane([string]$Text, [string]$Color = 'Cyan') {
    Write-Host "[heavy-lane] $Text" -ForegroundColor $Color
}

function Format-GB([double]$Bytes) {
    '{0:N1} GB' -f ($Bytes / 1GB)
}

function Format-Age([TimeSpan]$Span) {
    if ($Span.TotalHours -ge 1) { return '{0}h {1}m' -f [int][math]::Floor($Span.TotalHours), $Span.Minutes }
    if ($Span.TotalMinutes -ge 1) { return '{0}m {1}s' -f [int][math]::Floor($Span.TotalMinutes), $Span.Seconds }
    return '{0}s' -f [int]$Span.TotalSeconds
}

function Initialize-State {
    foreach ($d in @($script:StateDir, (Join-Path $script:StateDir 'queue'), (Join-Path $script:StateDir 'logs'))) {
        if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    }
}

# Commit memory is the memory Windows has promised to programs (RAM + page file).
# When it runs out, Windows refuses new memory and programs crash, even if
# "free RAM" looks fine. That is the number the gate watches.
function Get-Commit {
    $os = Get-CimInstance Win32_OperatingSystem -Property TotalVirtualMemorySize, FreeVirtualMemory, TotalVisibleMemorySize, FreePhysicalMemory
    $limit = [double]$os.TotalVirtualMemorySize * 1KB
    $free = [double]$os.FreeVirtualMemory * 1KB
    [pscustomobject]@{
        LimitBytes   = $limit
        UsedBytes    = $limit - $free
        FreeBytes    = $free
        RamBytes     = [double]$os.TotalVisibleMemorySize * 1KB
        RamFreeBytes = [double]$os.FreePhysicalMemory * 1KB
    }
}

function Get-ProcTable {
    Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine, PrivatePageCount, KernelModeTime, UserModeTime
}

# All processes started (directly or indirectly) by the given roots, roots included.
function Get-Descendants($Table, [int[]]$Roots) {
    $children = @{}
    foreach ($p in $Table) {
        $pp = [int]$p.ParentProcessId
        if ($pp -eq [int]$p.ProcessId) { continue }
        if (-not $children.ContainsKey($pp)) { $children[$pp] = New-Object System.Collections.Generic.List[int] }
        $children[$pp].Add([int]$p.ProcessId)
    }
    $seen = New-Object System.Collections.Generic.HashSet[int]
    $stack = New-Object System.Collections.Generic.Stack[int]
    foreach ($r in $Roots) { if ($r -gt 0) { $stack.Push($r) } }
    while ($stack.Count -gt 0) {
        $id = $stack.Pop()
        if (-not $seen.Add($id)) { continue }
        if ($children.ContainsKey($id)) { foreach ($c in $children[$id]) { $stack.Push($c) } }
    }
    return , $seen
}

function Get-TreePrivateBytes($Table, [int]$RootPid) {
    $ids = Get-Descendants $Table @($RootPid)
    $sum = [double]0
    foreach ($p in $Table) { if ($ids.Contains([int]$p.ProcessId)) { $sum += [double]$p.PrivatePageCount } }
    return $sum
}

function Get-StartTicks([int]$ProcessId) {
    try {
        $p = [System.Diagnostics.Process]::GetProcessById($ProcessId)
        try { return $p.StartTime.ToUniversalTime().Ticks } catch { return [long]-1 }
    } catch { return [long]0 }
}

# True if the process exists and (when we know it) started at the same moment,
# so a recycled process ID is not mistaken for the original owner.
function Test-Alive([int]$ProcessId, [long]$StartTicks) {
    if ($ProcessId -le 0) { return $false }
    $now = Get-StartTicks $ProcessId
    if ($now -eq 0) { return $false }
    if ($now -lt 0 -or $StartTicks -le 0) { return $true }
    return ([math]::Abs($now - $StartTicks) -lt [TimeSpan]::TicksPerSecond * 2)
}

# ------------------------------------------------------------- the queue --

function Get-QueueDir { Join-Path $script:StateDir 'queue' }

function New-Ticket([string]$JobName, [string]$CommandLine, [double]$Need) {
    $dir = Get-QueueDir
    for ($i = 0; $i -lt 20; $i++) {
        $file = Join-Path $dir ('{0:D20}-{1}.ticket' -f [DateTime]::UtcNow.Ticks, $PID)
        try {
            # CreateNew fails if the file exists, so two jobs can never share a ticket.
            $fs = [System.IO.File]::Open($file, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
            $fs.Dispose()
            $t = [pscustomobject]@{
                File = $file; Name = $JobName; Command = $CommandLine; NeedGB = [math]::Round($Need, 2)
                OwnerPid = $PID; OwnerStart = (Get-StartTicks $PID); JobPid = 0; JobStart = [long]0
                Created = (Get-Date).ToString('o')
            }
            Save-Ticket $t
            return $t
        } catch { Start-Sleep -Milliseconds 20 }
    }
    throw 'Could not create a lane ticket.'
}

function Save-Ticket($Ticket) {
    $data = $Ticket | Select-Object Name, Command, NeedGB, OwnerPid, OwnerStart, JobPid, JobStart, Created | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText($Ticket.File, $data)
}

# Live tickets, oldest first. Tickets whose owner and job have both gone are removed.
function Get-Queue {
    $list = New-Object System.Collections.Generic.List[object]
    $dir = Get-QueueDir
    if (-not (Test-Path -LiteralPath $dir)) { return , $list }
    foreach ($f in (Get-ChildItem -LiteralPath $dir -Filter '*.ticket' | Sort-Object Name)) {
        $t = $null
        try {
            $raw = [System.IO.File]::ReadAllText($f.FullName)
            if ($raw.Trim()) { $t = $raw | ConvertFrom-Json }
        } catch { $t = $null }
        if ($null -eq $t) {
            # Being written right now, or broken. Remove only if it is old.
            if ($f.LastWriteTime -lt (Get-Date).AddMinutes(-10)) { Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue }
            else { $list.Add([pscustomobject]@{ File = $f.FullName; Name = '(starting)'; Command = ''; NeedGB = 0; OwnerPid = 0; OwnerStart = 0; JobPid = 0; JobStart = 0; Created = $f.CreationTime.ToString('o') }) }
            continue
        }
        $ownerAlive = Test-Alive ([int]$t.OwnerPid) ([long]$t.OwnerStart)
        $jobAlive = ([int]$t.JobPid -gt 0) -and (Test-Alive ([int]$t.JobPid) ([long]$t.JobStart))
        if (-not $ownerAlive -and -not $jobAlive) {
            Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
            continue
        }
        $t | Add-Member -NotePropertyName File -NotePropertyValue $f.FullName -Force
        $list.Add($t)
    }
    return , $list
}

# ------------------------------------------- heavy jobs outside the lane --

# Only real worker processes count (node.exe, ffmpeg.exe), never the shells
# that launched them, and never watch-mode tools that run all day.
function Get-ForeignHeavy($Table, [int[]]$ExcludeRoots) {
    $exclude = Get-Descendants $Table $ExcludeRoots
    $found = @()
    foreach ($p in $Table) {
        if ($exclude.Contains([int]$p.ProcessId)) { continue }
        $n = [string]$p.Name
        $cl = [string]$p.CommandLine
        $label = $null
        if ($n -ieq 'ffmpeg.exe') { $label = 'ffmpeg' }
        elseif ($n -ieq 'node.exe' -and $cl) {
            if ($cl -match '(?i)(--watch|\swatch(\s|$)|\s-w(\s|$)|\sdev(\s|$))') { continue }
            if ($cl -match '(?i)next(\.js)?["'']?\s+build(\s|$)') { $label = 'next build' }
            elseif ($cl -match '(?i)vitest(\.mjs)?["'']?\s+(run(\s|$)|.*--run(\s|$))') { $label = 'vitest run' }
            elseif ($cl -match '(?i)(typescript[\\/]bin[\\/]tsc|[\\/]tsc(\.js)?["'']?)(\s|$)') { $label = 'tsc' }
        }
        if ($label) {
            # CPU time of the job and all its workers, to tell a busy job from a stuck one.
            $tree = Get-Descendants $Table @([int]$p.ProcessId)
            $cpu = [double]0
            foreach ($q in $Table) { if ($tree.Contains([int]$q.ProcessId)) { $cpu += [double]$q.KernelModeTime + [double]$q.UserModeTime } }
            $found += [pscustomobject]@{ Pid = [int]$p.ProcessId; Label = $label; Bytes = [double]$p.PrivatePageCount; CpuSeconds = $cpu / 1e7 }
        }
    }
    return , $found
}

# Keep only outside jobs that are still doing something. One whose CPU time has
# not moved for StuckMinutes is treated as stuck: the lane stops waiting for it
# (its memory still counts at the gate, and it is never closed).
function Select-ActiveForeign($Foreign, [hashtable]$Tracker, [datetime]$Now) {
    $active = @()
    foreach ($f in $Foreign) {
        $key = [string]$f.Pid
        if (-not $Tracker.ContainsKey($key) -or [math]::Abs([double]$Tracker[$key].Cpu - $f.CpuSeconds) -gt 0.5) {
            $Tracker[$key] = @{ Cpu = $f.CpuSeconds; Since = $Now; Told = $false }
        }
        if (($Now - $Tracker[$key].Since).TotalMinutes -lt $script:StuckMinutes) { $active += $f }
        elseif (-not $Tracker[$key].Told) {
            $Tracker[$key].Told = $true
            Write-Lane ("{0} (pid {1}) has used no CPU for {2} minutes, so it looks stuck. Not waiting for it any more (it is left running)." -f $f.Label, $f.Pid, $script:StuckMinutes) 'Yellow'
        }
    }
    return , $active
}

function Get-LaneRoots($Queue) {
    $roots = @($PID)
    foreach ($t in $Queue) {
        if ([int]$t.OwnerPid -gt 0) { $roots += [int]$t.OwnerPid }
        if ([int]$t.JobPid -gt 0) { $roots += [int]$t.JobPid }
    }
    return , $roots
}

# ----------------------------------------------------------- the ledger --

function Get-LedgerPath { Join-Path $script:StateDir 'ledger.json' }

function Get-Ledger {
    $h = @{}
    $path = Get-LedgerPath
    if (-not (Test-Path -LiteralPath $path)) { return $h }
    try {
        $obj = [System.IO.File]::ReadAllText($path) | ConvertFrom-Json
        foreach ($prop in $obj.jobs.PSObject.Properties) {
            $e = @{}
            foreach ($q in $prop.Value.PSObject.Properties) { $e[$q.Name] = $q.Value }
            $h[$prop.Name] = $e
        }
    } catch {
        Write-Lane "The ledger could not be read, starting a fresh one. ($($_.Exception.Message))" 'Yellow'
    }
    return $h
}

function Save-Ledger([hashtable]$Ledger) {
    $jobs = [ordered]@{}
    foreach ($k in ($Ledger.Keys | Sort-Object)) { $jobs[$k] = [pscustomobject]$Ledger[$k] }
    $json = [pscustomobject]@{ version = 1; jobs = [pscustomobject]$jobs } | ConvertTo-Json -Depth 5
    $path = Get-LedgerPath
    $tmp = "$path.$PID.tmp"
    [System.IO.File]::WriteAllText($tmp, $json)
    Move-Item -LiteralPath $tmp -Destination $path -Force
}

# How much commit headroom a job asks for. Until it has had a few good runs that
# were measured closely, the lane stays cautious: up to double the measured peak
# (but not more than an unknown job), and never less than MinLearnedGB.
function Get-JobNeedGB([hashtable]$Ledger, [string]$JobName) {
    if ($Ledger.ContainsKey($JobName) -and $Ledger[$JobName]['peakGB']) {
        $e = $Ledger[$JobName]
        $peak = [double]$e['peakGB']
        $trusted = if ($e.ContainsKey('okRuns')) { [int]$e['okRuns'] } else { 0 }
        if ($trusted -ge $script:TrustedRuns) { $need = $peak * $script:Margin }
        else { $need = [math]::Max($peak * $script:Margin, [math]::Min($peak * $script:NewJobMargin, $script:DefaultNeedGB)) }
        return [math]::Max($script:MinLearnedGB, $need)
    }
    return $script:DefaultNeedGB
}

# A short lock so two lane runs finishing at the same moment cannot overwrite
# each other's ledger update. The lock file deletes itself when released, even
# if the process is killed. Returns $null if the lock could not be had in time.
function Enter-LedgerLock([int]$TimeoutMs = 10000) {
    $path = Join-Path $script:StateDir 'ledger.lock'
    $until = (Get-Date).AddMilliseconds($TimeoutMs)
    while ($true) {
        try {
            return New-Object System.IO.FileStream($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None, 1, [System.IO.FileOptions]::DeleteOnClose)
        } catch {
            # Left over from a power cut (nobody holds it): remove it once it is old.
            try {
                $f = Get-Item -LiteralPath $path -ErrorAction Stop
                if ($f.LastWriteTime -lt (Get-Date).AddSeconds(-30)) { Remove-Item -LiteralPath $path -Force -ErrorAction Stop }
            } catch { }
            if ((Get-Date) -ge $until) { return $null }
            Start-Sleep -Milliseconds 50
        }
    }
}

# Learn from a run. A good run may lower the learned peak slowly (never below
# 75% of before); a crashed run can only raise it. A good run counts towards
# "trusted" only if its memory was checked at least every TrustedGapS seconds.
function Update-Ledger([string]$JobName, [double]$PeakBytes, [string]$Result, [int]$Attempts, [double]$Seconds, [int]$HeapMB, [double]$GapS = 0) {
    $lock = Enter-LedgerLock
    if ($null -eq $lock) { Write-Lane 'The ledger is busy; saving this run anyway.' 'DarkGray' }
    try { Update-LedgerUnlocked $JobName $PeakBytes $Result $Attempts $Seconds $HeapMB $GapS }
    finally { if ($lock) { $lock.Dispose() } }
}

function Update-LedgerUnlocked([string]$JobName, [double]$PeakBytes, [string]$Result, [int]$Attempts, [double]$Seconds, [int]$HeapMB, [double]$GapS) {
    $ledger = Get-Ledger
    $e = if ($ledger.ContainsKey($JobName)) { $ledger[$JobName] } else { @{ runs = 0 } }
    $peak = [math]::Round($PeakBytes / 1GB, 2)
    $old = if ($e.ContainsKey('peakGB') -and $e['peakGB']) { [double]$e['peakGB'] } else { 0 }
    if ($Result -eq 'ok') { $new = if ($old -gt 0) { [math]::Max($peak, [math]::Round($old * 0.75, 2)) } else { $peak } }
    else { $new = [math]::Max($peak, $old) }
    if ($new -gt 0) { $e['peakGB'] = $new }
    $e['runs'] = [int]$e['runs'] + 1
    $ok = if ($e.ContainsKey('okRuns')) { [int]$e['okRuns'] } else { 0 }
    if ($Result -eq 'ok' -and $GapS -le $script:TrustedGapS) { $ok++ }
    $e['okRuns'] = $ok
    if ($GapS -gt 0) { $e['lastCheckGapS'] = [math]::Round($GapS, 1) }
    $e['lastResult'] = $Result
    $e['lastAttempts'] = $Attempts
    $e['lastSeconds'] = [int]$Seconds
    $e['lastRun'] = (Get-Date).ToString('yyyy-MM-dd HH:mm')
    if ($HeapMB -gt 0) { $e['heapMB'] = $HeapMB }
    $ledger[$JobName] = $e
    Save-Ledger $ledger
}

function Test-MemorySignature([string]$Text) {
    if (-not $Text) { return $null }
    foreach ($s in $script:MemorySignatures) {
        if ($Text.IndexOf($s, [StringComparison]::OrdinalIgnoreCase) -ge 0) { return $s }
    }
    return $null
}

# ----------------------------------------------------------- suggestions --

function Get-TopUsers($Table, [int]$Count = 8) {
    $Table | Group-Object { ([string]$_.Name) -replace '\.exe$', '' } | ForEach-Object {
        $sum = 0.0
        foreach ($p in $_.Group) { $sum += [double]$p.PrivatePageCount }
        [pscustomobject]@{ Name = $_.Name; Count = $_.Count; Bytes = $sum }
    } | Sort-Object Bytes -Descending | Select-Object -First $Count
}

# Plain-English hints. Heavy Lane never closes, kills or pauses anything itself.
function Get-Suggestions($Top, $Commit) {
    $tips = @()
    foreach ($u in $Top) {
        $gb = Format-GB $u.Bytes
        $n = $u.Name
        if ($u.Bytes -lt 400MB) { continue }
        switch -Regex ($n) {
            '^DtsApo\d*Service$' { $tips += "The DTS audio service ($n) holds $gb. It normally needs a few MB, so this looks like a leak. Restarting the PC frees it (or restart that service in the Services app, which needs an admin)."; break }
            '^PhoneExperienceHost$' { $tips += "Phone Link holds $gb. If you are not using it, close it (right-click its icon in the taskbar tray and choose Exit)."; break }
            '^claude$' { $tips += "Claude ($($u.Count) processes) holds $gb. Each open chat or coding session keeps its own processes, so closing the ones you have finished frees memory."; break }
            '^node$' { $tips += "$($u.Count) Node.js processes hold $gb (dev servers, watchers, tools). Stop the dev servers you are not using right now."; break }
            '^(chrome|msedge|firefox|brave|opera)$' { $tips += "Your browser ($n) holds $gb. Closing tabs you do not need helps."; break }
            '^msedgewebview2$' { $tips += "Web views (used inside apps such as Widgets, Teams or Outlook) hold $gb. Closing those apps frees it."; break }
            '^(vmmem|vmmemWSL)$' { $tips += "WSL or Docker holds $gb. If you do not need it now, run: wsl --shutdown"; break }
            '^(Code|Cursor)$' { $tips += "Your code editor ($n) holds $gb. Closing windows or extensions you are not using helps."; break }
            '^(Memory Compression|System|Registry|MsMpEng|csrss|dwm|lsass|svchost)$' { break }
            default { if ($u.Bytes -ge 1GB) { $tips += "$n holds $gb. If you do not need it right now, closing it gives heavy jobs more room." } }
        }
    }
    try {
        $auto = (Get-CimInstance Win32_ComputerSystem -Property AutomaticManagedPagefile).AutomaticManagedPagefile
        if ($auto -and $Commit.FreeBytes -lt 4GB) {
            $tips += "Windows manages the page file size by itself and grows it only when asked, which can be too slow for a build. A fixed, larger page file gives steady room: System > About > Advanced system settings > Performance Settings > Advanced > Virtual memory (needs an admin and a restart)."
        }
    } catch { }
    return , $tips
}

# --------------------------------------------------------------- status --

function Invoke-Status {
    Initialize-State
    $c = Get-Commit
    $table = @(Get-ProcTable)
    Write-Host ''
    Write-Host "Heavy Lane $script:Version - status" -ForegroundColor Cyan
    Write-Host ''
    $pct = 100 * $c.UsedBytes / $c.LimitBytes
    Write-Host ("Commit memory (what Windows has promised to programs): {0} used of {1} ({2:N0}%)." -f (Format-GB $c.UsedBytes), (Format-GB $c.LimitBytes), $pct)
    $color = if ($c.FreeBytes -lt 3GB) { 'Red' } elseif ($c.FreeBytes -lt 6GB) { 'Yellow' } else { 'Green' }
    Write-Host ("Room for new work (commit headroom): {0}" -f (Format-GB $c.FreeBytes)) -ForegroundColor $color
    Write-Host ("Free RAM: {0} of {1}. (Free RAM is not the limit that crashes builds; commit headroom is.)" -f (Format-GB $c.RamFreeBytes), (Format-GB $c.RamBytes)) -ForegroundColor DarkGray
    Write-Host ''

    $queue = Get-Queue
    if ($queue.Count -eq 0) { Write-Host 'Lane: free.' -ForegroundColor Green }
    else {
        $i = 0
        foreach ($t in $queue) {
            $age = Format-Age ((Get-Date) - [DateTime]::Parse([string]$t.Created))
            if ($i -eq 0) {
                if ([int]$t.JobPid -gt 0) { Write-Host ("Lane: busy. '{0}' is running (for {1})." -f $t.Name, $age) -ForegroundColor Yellow }
                else { Write-Host ("Lane: '{0}' is first in line, waiting for room (for {1})." -f $t.Name, $age) -ForegroundColor Yellow }
            } else {
                Write-Host ("  waiting #{0}: '{1}' (waiting {2}, needs {3} GB)" -f $i, $t.Name, $age, $t.NeedGB)
            }
            $i++
        }
    }
    $foreign = Get-ForeignHeavy $table (Get-LaneRoots $queue)
    if ($foreign.Count -gt 0) {
        Write-Host 'Heavy jobs running outside the lane (the lane waits for these):' -ForegroundColor Yellow
        foreach ($f in $foreign) { Write-Host ("  {0}  pid {1}  {2}, CPU used so far {3:N0} s" -f $f.Label, $f.Pid, (Format-GB $f.Bytes), $f.CpuSeconds) }
    }
    Write-Host ''

    $top = @(Get-TopUsers $table 8)
    Write-Host 'Biggest memory users (private memory, which is what counts against commit):'
    foreach ($u in $top) {
        $cnt = if ($u.Count -gt 1) { " ($($u.Count) processes)" } else { '' }
        Write-Host ("  {0,8}  {1}{2}" -f (Format-GB $u.Bytes), $u.Name, $cnt)
    }
    Write-Host ''
    $tips = Get-Suggestions $top $c
    if ($tips.Count -gt 0) {
        Write-Host 'Suggestions (Heavy Lane never closes anything itself):'
        foreach ($t in $tips) { Write-Host "  - $t" }
    } else {
        Write-Host 'No suggestions: nothing unusual is holding memory.'
    }
    Write-Host ''
    return 0
}

# --------------------------------------------------------------- ledger --

function Invoke-LedgerView {
    Initialize-State
    $ledger = Get-Ledger
    Write-Host ''
    Write-Host "Heavy Lane $script:Version - what the lane has learned" -ForegroundColor Cyan
    if ($ledger.Count -eq 0) {
        Write-Host "Nothing yet. New jobs are assumed to need $script:DefaultNeedGB GB until their first run is measured."
        Write-Host ''
        return 0
    }
    $rows = foreach ($k in ($ledger.Keys | Sort-Object)) {
        $e = $ledger[$k]
        [pscustomobject]@{
            Job          = $k
            'Peak (GB)'  = $e['peakGB']
            'Needs (GB)' = [math]::Round((Get-JobNeedGB $ledger $k), 1)
            Runs         = $e['runs']
            Trusted      = $(if ($e.ContainsKey('okRuns')) { $e['okRuns'] } else { 0 })
            'Last result' = $e['lastResult']
            Tries        = $e['lastAttempts']
            'Last run'   = $e['lastRun']
        }
    }
    $rows | Format-Table -AutoSize | Out-String -Width 200 | Write-Host
    Write-Host "Ledger file: $(Get-LedgerPath)" -ForegroundColor DarkGray
    Write-Host ''
    return 0
}

# ------------------------------------------------------------------ run --

function Join-CommandLine([string[]]$Parts) {
    $out = foreach ($p in $Parts) {
        if ($p -eq '' -or $p -match '\s') { '"' + ($p -replace '"', '\"') + '"' } else { $p }
    }
    return ($out -join ' ')
}

# Wait until: this job is first in the queue, no heavy job is running outside
# the lane, and Windows has enough commit headroom. Returns $true when clear.
function Wait-Turn($Ticket, [double]$Need, [datetime]$Deadline) {
    $lastReason = ''
    $stuck = @{}
    $memSince = $null
    $hinted = $false
    while ($true) {
        $queue = Get-Queue
        $reason = ''
        $ahead = @()
        foreach ($t in $queue) { if ([System.IO.Path]::GetFileName($t.File) -eq [System.IO.Path]::GetFileName($Ticket.File)) { break }; $ahead += $t }
        if ($ahead.Count -gt 0) {
            $reason = "Waiting in line: {0} job(s) ahead (first: '{1}')." -f $ahead.Count, $ahead[0].Name
        }
        $table = $null
        if (-not $reason -and -not $IgnoreOthers) {
            $table = @(Get-ProcTable)
            $foreign = Select-ActiveForeign (Get-ForeignHeavy $table (Get-LaneRoots $queue)) $stuck (Get-Date)
            if ($foreign.Count -gt 0) {
                $reason = "Waiting for a heavy job started outside the lane to finish: {0} (pid {1})." -f $foreign[0].Label, $foreign[0].Pid
            }
        }
        if (-not $reason) {
            $c = Get-Commit
            $needBytes = ($Need + $script:ReserveGB) * 1GB
            if ($c.FreeBytes -lt $needBytes) {
                $reason = "Waiting for memory: this job needs about {0:N1} GB of commit headroom (plus {1} GB spare), Windows has {2} right now." -f $Need, $script:ReserveGB, (Format-GB $c.FreeBytes)
                if ($null -eq $memSince) { $memSince = Get-Date }
                if (-not $hinted -and ((Get-Date) - $memSince).TotalSeconds -ge 60) {
                    $hinted = $true
                    if ($null -eq $table) { $table = @(Get-ProcTable) }
                    $tips = Get-Suggestions (Get-TopUsers $table 8) $c
                    if ($tips.Count -gt 0) {
                        Write-Lane 'To make room sooner, you could:' 'Yellow'
                        foreach ($t in $tips) { Write-Host "    - $t" -ForegroundColor Yellow }
                    }
                }
            } else { $memSince = $null }
        }
        if (-not $reason) { return $true }
        if ($reason -ne $lastReason) { Write-Lane $reason 'Yellow'; $lastReason = $reason }
        if ((Get-Date) -ge $Deadline) { return $false }
        Start-Sleep -Milliseconds $script:PollMs
    }
}

# Print new lines from the job's log and look for memory-crash signatures.
function Read-NewOutput($Reader, [hashtable]$St, [bool]$Final) {
    $text = $St.Pending + $Reader.ReadToEnd()
    if (-not $text) { return }
    $lines = @($text -split "`r?`n")
    if ($Final) {
        $St.Pending = ''
        if ($lines.Count -gt 0 -and $lines[-1] -eq '') { $lines = @($lines | Select-Object -First ($lines.Count - 1)) }
    } else {
        $St.Pending = $lines[-1]
        $lines = @($lines | Select-Object -First ($lines.Count - 1))
    }
    foreach ($l in $lines) {
        Write-Host $l
        if (-not $St.Sig) { $St.Sig = Test-MemorySignature $l }
    }
}
# Start the job, show its output live, and measure its whole process tree.
function Invoke-Job([string]$CommandLine, [string]$LogFile, [string]$NodeOptions, $Ticket) {
    # The command runs exactly as typed at a cmd prompt ("cmd /d /s /c <command>").
    # Its output and errors are copied by .NET into two log files (no cmd-level
    # redirection, so brackets, "&" and quotes in the command are left alone).
    $errFile = $LogFile -replace '\.log$', '.err.log'
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $env:ComSpec
    if (-not $psi.FileName) { $psi.FileName = 'cmd.exe' }
    $psi.Arguments = '/d /s /c "' + $CommandLine + '"'
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.WorkingDirectory = (Get-Location).ProviderPath
    if ($null -ne $NodeOptions) { $psi.EnvironmentVariables['NODE_OPTIONS'] = $NodeOptions }
    $psi.EnvironmentVariables['HEAVY_LANE_JOB'] = $Ticket.Name   # lets a nested "heavy-lane run" pass straight through

    $share = [System.IO.FileShare]'ReadWrite, Delete'
    # Buffer size 1 = write through at once, so the live view is not held back.
    $outW = New-Object System.IO.FileStream($LogFile, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, $share, 1)
    $errW = New-Object System.IO.FileStream($errFile, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, $share, 1)
    $p = [System.Diagnostics.Process]::Start($psi)
    $null = $p.Handle   # keep the handle so the exit code stays readable
    try { $p.PriorityClass = 'BelowNormal' } catch { }
    $copyOut = $p.StandardOutput.BaseStream.CopyToAsync($outW, 4096)
    $copyErr = $p.StandardError.BaseStream.CopyToAsync($errW, 4096)
    $Ticket.JobPid = $p.Id
    $Ticket.JobStart = Get-StartTicks $p.Id
    try { Save-Ticket $Ticket } catch { }

    $outR = New-Object System.IO.StreamReader((New-Object System.IO.FileStream($LogFile, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, $share)), [System.Text.Encoding]::UTF8)
    $errR = New-Object System.IO.StreamReader((New-Object System.IO.FileStream($errFile, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, $share)), [System.Text.Encoding]::UTF8)
    $stOut = @{ Pending = ''; Sig = $null }
    $stErr = @{ Pending = ''; Sig = $null }

    # Memory: every second, add up the private memory of the job's processes
    # (cheap). Look for new worker processes every 2 s at first, then every 5 s
    # (a full process list is slow on a busy PC).
    $procs = @{ ([int]$p.Id) = $p }
    $peak = [double]0
    $maxGap = [double]0
    $began = Get-Date
    $lastSample = [datetime]::MinValue
    $lastTree = [datetime]::MinValue
    try {
        while (-not $p.HasExited) {
            $now = Get-Date
            $treeEvery = if (($now - $began).TotalSeconds -lt 30) { 2000 } else { $script:TreeRefreshMs }
            if (($now - $lastTree).TotalMilliseconds -ge $treeEvery) {
                $lastTree = $now
                try {
                    foreach ($id in (Get-Descendants @(Get-ProcTable) @([int]$p.Id))) {
                        if (-not $procs.ContainsKey($id)) { try { $procs[$id] = [System.Diagnostics.Process]::GetProcessById($id) } catch { } }
                    }
                } catch { }
            }
            $now = Get-Date
            if (($now - $lastSample).TotalMilliseconds -ge $script:SampleMs) {
                if ($lastSample -ne [datetime]::MinValue) {
                    $gap = ($now - $lastSample).TotalSeconds
                    if ($gap -gt $maxGap) { $maxGap = $gap }
                }
                $lastSample = $now
                $sum = [double]0
                foreach ($k in @($procs.Keys)) {
                    $q = $procs[$k]
                    try {
                        $q.Refresh()
                        if ($q.HasExited) { $procs.Remove($k); continue }
                        $sum += [double]$q.PrivateMemorySize64
                    } catch { $procs.Remove($k) }
                }
                if ($sum -gt $peak) { $peak = $sum }
            }
            Read-NewOutput $outR $stOut $false
            Read-NewOutput $errR $stErr $false
            Start-Sleep -Milliseconds 250
        }
        $p.WaitForExit()
        # Let the copies finish (a leftover background process may keep them open).
        try { [void]$copyOut.Wait(5000) } catch { }
        try { [void]$copyErr.Wait(5000) } catch { }
        Read-NewOutput $outR $stOut $true
        Read-NewOutput $errR $stErr $true
    } finally {
        foreach ($d in @($outR, $errR, $outW, $errW)) { try { $d.Dispose() } catch { } }
    }
    $signature = if ($stOut.Sig) { $stOut.Sig } else { $stErr.Sig }
    $code = $p.ExitCode
    if (-not $signature -and ($script:MemoryExitCodes -contains $code)) { $signature = 'Windows out-of-memory exit code' }
    [pscustomobject]@{ ExitCode = $code; PeakBytes = $peak; Signature = $signature; GapS = $maxGap }
}

function Invoke-Run {
    $parts = @()
    if ($Rest) { $parts = @($Rest | Where-Object { $_ -ne '--' }) }
    $commandLine = if ($Cmd) { $Cmd } else { Join-CommandLine $parts }
    if (-not $commandLine.Trim()) {
        Write-Lane 'Nothing to run. Usage: heavy-lane run -Name <job> -- <command>' 'Red'
        return $script:ExitUsage
    }
    $jobName = $Name
    if (-not $jobName) {
        $words = @($commandLine -split '\s+' | Where-Object { $_ } | Select-Object -First 3)
        $jobName = ($words -join ' ')
    }
    $jobName = ($jobName -replace '[^\w\.\- ]', '_').Trim()

    # Already inside a laned job (a build script that calls the lane again):
    # it already holds the lane, so run straight away instead of waiting for itself.
    if ($env:HEAVY_LANE_JOB) {
        Write-Lane ("Already inside the lane (job '{0}'), running '{1}' directly." -f $env:HEAVY_LANE_JOB, $jobName) 'DarkGray'
        # Started directly (not through a PowerShell pipe) so its output keeps its characters.
        $npsi = New-Object System.Diagnostics.ProcessStartInfo
        $npsi.FileName = $env:ComSpec
        $npsi.Arguments = '/d /s /c "' + $commandLine + '"'
        $npsi.UseShellExecute = $false
        $npsi.WorkingDirectory = (Get-Location).ProviderPath
        $np = [System.Diagnostics.Process]::Start($npsi)
        $null = $np.Handle
        $np.WaitForExit()
        return [int]$np.ExitCode
    }

    Initialize-State
    $ledger = Get-Ledger
    $need = if ($NeedGB -gt 0) { $NeedGB } else { Get-JobNeedGB $ledger $jobName }
    $ramMB = (Get-Commit).RamBytes / 1MB
    $heapMB = [int]([math]::Min(4096, [math]::Max($script:HeapStartMB, [math]::Floor($ramMB / 4 / 512) * 512)))
    if ($ledger.ContainsKey($jobName) -and $ledger[$jobName]['heapMB']) { $heapMB = [int]$ledger[$jobName]['heapMB'] }
    $userSetHeap = ($env:NODE_OPTIONS -and $env:NODE_OPTIONS -match 'max-old-space-size')

    $me = Get-Process -Id $PID
    $oldPriority = $me.PriorityClass
    try { $me.PriorityClass = 'BelowNormal' } catch { }   # the job inherits this

    $known = if ($NeedGB -gt 0) { 'set by -NeedGB' } elseif ($ledger.ContainsKey($jobName)) { 'learned from earlier runs' } else { 'first run, so assumed' }
    Write-Lane ("Job '{0}': needs about {1:N1} GB ({2})." -f $jobName, $need, $known)
    $ticket = New-Ticket $jobName $commandLine $need
    $started = Get-Date
    $attempt = 0
    $bestPeak = [double]0
    $lastExit = 0
    try {
        while ($true) {
            $attempt++
            $deadline = (Get-Date).AddMinutes($MaxWaitMinutes)
            if (-not (Wait-Turn $ticket $need $deadline)) {
                if ($attempt -gt 1) {
                    Write-Lane ("The job ran out of memory, and after waiting {0} minutes there was still not enough room to retry. Run 'heavy-lane status' to see what to close, then try again." -f $MaxWaitMinutes) 'Red'
                    return $lastExit
                }
                Write-Lane ("Gave up after waiting {0} minutes. Nothing was run. Run 'heavy-lane status' to see what is using memory, or try again with -MaxWaitMinutes." -f $MaxWaitMinutes) 'Red'
                return $script:ExitWaitTimeout
            }
            $nodeOptions = $null
            if (-not $NoHeapCap -and -not $userSetHeap) {
                $nodeOptions = (([string]$env:NODE_OPTIONS) + " --max-old-space-size=$heapMB").Trim()
            }
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $log = Join-Path (Join-Path $script:StateDir 'logs') ('{0}-{1}-try{2}.log' -f ($jobName -replace ' ', '_'), $stamp, $attempt)
            $capText = if ($nodeOptions) { ", Node heap cap $heapMB MB" } else { '' }
            Write-Lane ("Lane is yours. Starting try {0} of {1} at below-normal priority{2}: {3}" -f $attempt, ($MaxRetries + 1), $capText, $commandLine) 'Green'
            $r = Invoke-Job $commandLine $log $nodeOptions $ticket
            if ($r.PeakBytes -gt $bestPeak) { $bestPeak = $r.PeakBytes }
            $lastExit = $r.ExitCode
            $seconds = ((Get-Date) - $started).TotalSeconds
            if ($r.ExitCode -eq 0) {
                Update-Ledger $jobName $r.PeakBytes 'ok' $attempt $seconds $(if ($nodeOptions) { $heapMB } else { 0 }) $r.GapS
                Write-Lane ("Done. Peak memory {0}. Learned for next time." -f (Format-GB $r.PeakBytes)) 'Green'
                if ($r.GapS -gt $script:TrustedGapS) {
                    Write-Lane ("The PC was so busy that memory could only be checked every {0:N0} s, so a short peak may have been missed. The lane stays cautious with this job." -f $r.GapS) 'DarkGray'
                }
                return 0
            }
            if ($r.Signature -and $attempt -le $MaxRetries) {
                $need = [math]::Max($need, ($bestPeak / 1GB) * $script:Margin) * $script:RatchetFactor
                $heapHit = $false
                foreach ($h in $script:HeapSignatures) { if ($r.Signature -ieq $h) { $heapHit = $true } }
                if ($heapHit -and $nodeOptions) { $heapMB = [math]::Min($script:HeapMaxMB, $heapMB + $script:HeapStepMB) }
                Update-Ledger $jobName $bestPeak 'memory crash' $attempt $seconds $(if ($nodeOptions) { $heapMB } else { 0 })
                Write-Lane ("The job ran out of memory ('{0}', exit code {1}). This is not a bug in your code. Retrying when {2:N1} GB is free (retry {3} of {4})." -f $r.Signature, $r.ExitCode, $need, $attempt, $MaxRetries) 'Yellow'
                Start-Sleep -Seconds $RetryDelaySeconds
                continue
            }
            if ($r.Signature) {
                Update-Ledger $jobName $bestPeak 'memory crash' $attempt $seconds 0
                Write-Lane ("The job ran out of memory again ('{0}') and all {1} retries are used up. Run 'heavy-lane status' to see what to close, then try again." -f $r.Signature, $MaxRetries) 'Red'
            } else {
                Update-Ledger $jobName $bestPeak 'failed' $attempt $seconds 0
                Write-Lane ("The job failed with exit code {0}. That looks like a real error, not lack of memory, so it was not retried." -f $r.ExitCode) 'Red'
            }
            return $r.ExitCode
        }
    } finally {
        Remove-Item -LiteralPath $ticket.File -Force -ErrorAction SilentlyContinue
        try { $me.PriorityClass = $oldPriority } catch { }
        # Keep the newest logs (30 runs: output and errors).
        Get-ChildItem -LiteralPath (Join-Path $script:StateDir 'logs') -Filter '*.log' -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -Skip 60 |
            Remove-Item -Force -ErrorAction SilentlyContinue
    }
}

# ------------------------------------------------------------- selftest --

function Invoke-Selftest {
    $home0 = $env:HEAVY_LANE_HOME
    $poll0 = $env:HEAVY_LANE_POLL_MS
    $state0 = $script:StateDir
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('heavy-lane-selftest-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Path $tmp -Force | Out-Null
    $script:StateDir = $tmp
    $env:HEAVY_LANE_HOME = $tmp
    $env:HEAVY_LANE_POLL_MS = '300'
    Initialize-State
    $results = New-Object System.Collections.Generic.List[object]
    $check = {
        param([string]$What, [bool]$Ok, [string]$Detail)
        $results.Add([pscustomobject]@{ Ok = $Ok; What = $What })
        $mark = if ($Ok) { 'PASS' } else { 'FAIL' }
        $color = if ($Ok) { 'Green' } else { 'Red' }
        $d = if ($Detail) { "  ($Detail)" } else { '' }
        Write-Host ("  {0}  {1}{2}" -f $mark, $What, $d) -ForegroundColor $color
    }
    $self = $PSCommandPath
    $ps = Join-Path $PSHOME 'powershell.exe'
    $lane = {
        param([string]$LaneArgs, [string]$OutFile, [bool]$Wait = $true)
        $argLine = '-NoProfile -ExecutionPolicy Bypass -File "' + $self + '" ' + $LaneArgs
        $sp = @{ FilePath = $ps; ArgumentList = $argLine; WorkingDirectory = $tmp; NoNewWindow = $true; PassThru = $true
            RedirectStandardOutput = $OutFile; RedirectStandardError = ($OutFile + '.err') }
        $proc = Start-Process @sp
        $null = $proc.Handle
        if ($Wait) { $proc.WaitForExit() }
        return $proc
    }
    $readOut = {
        param([string]$f)
        $t = ''
        foreach ($x in @($f, ($f + '.err'))) { if (Test-Path $x) { $t += [System.IO.File]::ReadAllText($x, [System.Text.Encoding]::UTF8) } }
        return $t
    }
    Write-Host ''
    Write-Host "Heavy Lane $script:Version - selftest (uses a temporary folder, never the real lane)" -ForegroundColor Cyan
    try {
        # 1. Commit memory can be read.
        $c = Get-Commit
        & $check 'reads commit memory (used, limit, headroom)' ($c.LimitBytes -gt 0 -and $c.UsedBytes -gt 0 -and $c.FreeBytes -gt 0) ("{0} free of {1}" -f (Format-GB $c.FreeBytes), (Format-GB $c.LimitBytes))

        # 2. Private memory per process is measured.
        $mine = @(Get-ProcTable | Where-Object { [int]$_.ProcessId -eq $PID })
        $ok = $mine.Count -eq 1 -and [double]$mine[0].PrivatePageCount -gt 10MB
        & $check 'measures private memory per process' $ok

        # 3. Memory crash signatures vs real errors.
        $memLines = @(
            'Error: Node.js subprocess crashed while evaluating loaders: failed to receive message',
            'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
            'Error: spawn ENOMEM',
            'The paging file is too small for this operation to complete.'
        )
        $realLines = @(
            "Type error: Property 'x' does not exist on type 'Y'.",
            'FAIL  src/app.test.ts > adds numbers',
            'Module not found: Can''t resolve ''./missing'''
        )
        $okSig = $true
        foreach ($l in $memLines) { if (-not (Test-MemorySignature $l)) { $okSig = $false } }
        foreach ($l in $realLines) { if (Test-MemorySignature $l) { $okSig = $false } }
        & $check 'tells memory crashes apart from real errors' $okSig

        # 4. Ledger maths: unknown 3 GB; cautious until 3 closely measured good runs; then peak + 20%; floor 1.5 GB.
        $l0 = Get-Ledger
        $okL = ((Get-JobNeedGB $l0 'never-seen') -eq $script:DefaultNeedGB)
        Update-Ledger 'maths' (2GB) 'ok' 1 10 0 1
        $okL = $okL -and ([math]::Abs((Get-JobNeedGB (Get-Ledger) 'maths') - 3.0) -lt 0.01)
        Update-Ledger 'maths' (1GB) 'memory crash' 1 10 0 1
        $okL = $okL -and ([double](Get-Ledger)['maths']['peakGB'] -eq 2)
        Update-Ledger 'maths' (1GB) 'ok' 1 10 0 9
        $e = (Get-Ledger)['maths']
        $okL = $okL -and ([double]$e['peakGB'] -eq 1.5) -and ([int]$e['okRuns'] -eq 1)
        Update-Ledger 'maths' (1.5GB) 'ok' 1 10 0 1
        Update-Ledger 'maths' (1.5GB) 'ok' 1 10 0 1
        $okL = $okL -and ([math]::Abs((Get-JobNeedGB (Get-Ledger) 'maths') - 1.8) -lt 0.01)
        $okL = $okL -and ((Get-JobNeedGB @{ tiny = @{ peakGB = 0.2; okRuns = 5 } } 'tiny') -eq $script:MinLearnedGB)
        & $check 'ledger: unknown 3 GB, cautious until 3 well-measured runs, then peak + 20%, crashes never lower it' $okL

        # 4b. The ledger lock keeps two updates apart and cleans up after itself.
        $l1 = Enter-LedgerLock 1000
        $l2 = Enter-LedgerLock 300
        $okLock = ($null -ne $l1) -and ($null -eq $l2)
        if ($l1) { $l1.Dispose() }
        $l3 = Enter-LedgerLock 1000
        $okLock = $okLock -and ($null -ne $l3)
        if ($l3) { $l3.Dispose() }
        $okLock = $okLock -and -not (Test-Path (Join-Path $tmp 'ledger.lock'))
        & $check 'locks the ledger while saving' $okLock
        # 5. A ticket whose owner has died is cleared.
        $dead = Start-Process -FilePath $env:ComSpec -ArgumentList '/c exit' -PassThru -WindowStyle Hidden
        $deadStart = Get-StartTicks $dead.Id
        $dead.WaitForExit()
        $fake = Join-Path (Get-QueueDir) ('{0:D20}-{1}.ticket' -f ([DateTime]::UtcNow.Ticks - 1000000000), $dead.Id)
        $json = [pscustomobject]@{ Name = 'ghost'; Command = 'x'; NeedGB = 1; OwnerPid = $dead.Id; OwnerStart = $deadStart; JobPid = 0; JobStart = 0; Created = (Get-Date).ToString('o') } | ConvertTo-Json -Compress
        [System.IO.File]::WriteAllText($fake, $json)
        $q = Get-Queue
        & $check "clears a dead job's ticket" ((-not (Test-Path $fake)) -and $q.Count -eq 0)

        # 6. A live ticket ahead of us blocks; ours is second.
        $live = New-Ticket 'holder' 'x' 1
        $q = Get-Queue
        & $check 'keeps a live ticket and queues in order' ($q.Count -eq 1 -and $q[0].Name -eq 'holder')
        Remove-Item -LiteralPath $live.File -Force

        # 7. An outside job that stops using CPU stops blocking the lane; a busy one keeps blocking.
        $tracker = @{}
        $t0 = Get-Date
        $busy = [pscustomobject]@{ Pid = 101; Label = 'next build'; Bytes = 1GB; CpuSeconds = 10 }
        $idle = [pscustomobject]@{ Pid = 202; Label = 'tsc'; Bytes = 1GB; CpuSeconds = 50 }
        $a1 = Select-ActiveForeign @($busy, $idle) $tracker $t0
        $busy.CpuSeconds = 40
        $a2 = Select-ActiveForeign @($busy, $idle) $tracker $t0.AddMinutes($script:StuckMinutes + 1)
        & $check 'stops waiting for an outside job that looks stuck' ($a1.Count -eq 2 -and $a2.Count -eq 1 -and $a2[0].Pid -eq 101)

        $common = '-IgnoreOthers -NeedGB 0.01 -RetryDelaySeconds 0'

        # 7. A simple job runs, output is shown, exit code 0, and the ledger learns.
        $o = Join-Path $tmp 'ok.txt'
        $p = & $lane ("run -Name selftest-ok $common -Cmd ""echo hello-from-lane""") $o
        $out = & $readOut $o
        $okRun = ($p.ExitCode -eq 0) -and ($out -match 'hello-from-lane') -and (Get-Ledger).ContainsKey('selftest-ok')
        & $check 'runs a job, shows its output, records it in the ledger' $okRun ("exit $($p.ExitCode)")

        # 8. The "-- command" form works and the exit code comes back.
        $o = Join-Path $tmp 'args.txt'
        $p = & $lane ("run -Name selftest-args $common -- cmd /c exit 7") $o
        & $check 'accepts "-- <command>" and returns its exit code' ($p.ExitCode -eq 7) ("exit $($p.ExitCode)")

        # 9. A real error is not retried.
        $o = Join-Path $tmp 'real.txt'
        $p = & $lane ("run -Name selftest-real $common -Cmd ""echo error TS2322: Type string is not assignable & exit /b 2""") $o
        $e = (Get-Ledger)['selftest-real']
        & $check 'does not retry a real error' ($p.ExitCode -eq 2 -and [int]$e['lastAttempts'] -eq 1) ("exit $($p.ExitCode), tries $($e['lastAttempts'])")

        # 10. A memory crash is retried (here: 2 retries, then gives up with the job's exit code).
        $o = Join-Path $tmp 'oom.txt'
        $p = & $lane ("run -Name selftest-oom $common -MaxRetries 2 -Cmd ""echo FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory & exit /b 134""") $o
        $e = (Get-Ledger)['selftest-oom']
        & $check 'retries a memory crash, then stops' ($p.ExitCode -eq 134 -and [int]$e['lastAttempts'] -eq 3 -and [int]$e['heapMB'] -gt $script:HeapStartMB) ("exit $($p.ExitCode), tries $($e['lastAttempts']), heap cap raised to $($e['heapMB']) MB")

        # 11. Memory of a grandchild process counts toward the peak.
        $o = Join-Path $tmp 'tree.txt'
        $grand = 'cmd /c powershell -NoProfile -Command \"$b = New-Object byte[] 300MB; [Array]::Clear($b,0,$b.Length); Start-Sleep -Seconds 5\"'
        $p = & $lane ("run -Name selftest-tree $common -Cmd ""$grand""") $o
        $e = (Get-Ledger)['selftest-tree']
        $peak = if ($e) { [double]$e['peakGB'] } else { 0 }
        & $check "counts a grandchild's memory in the peak" ($p.ExitCode -eq 0 -and $peak -ge 0.25) ("peak $peak GB")

        # 12. Two jobs at once take turns.
        $marks = Join-Path $tmp 'order.txt'
        $job = { param($tag) "-Cmd ""echo $tag-start>>order.txt & ping -n 3 127.0.0.1 >nul & echo $tag-end>>order.txt""" }
        $pa = & $lane ("run -Name selftest-a $common " + (& $job 'A')) (Join-Path $tmp 'a.txt') $false
        Start-Sleep -Milliseconds 700
        $pb = & $lane ("run -Name selftest-b $common " + (& $job 'B')) (Join-Path $tmp 'b.txt') $false
        $pa.WaitForExit(); $pb.WaitForExit()
        $lines = @(Get-Content $marks -ErrorAction SilentlyContinue | ForEach-Object { $_.Trim() })
        $okOrder = ($lines.Count -eq 4) -and ($lines[0].Substring(0, 1) -eq $lines[1].Substring(0, 1)) -and ($lines[2].Substring(0, 1) -eq $lines[3].Substring(0, 1)) -and ($lines[0] -like '*-start') -and ($lines[1] -like '*-end')
        & $check 'two jobs at the same time take turns' $okOrder ($lines -join ', ')

        # 13. Waiting has a limit.
        $o = Join-Path $tmp 'wait.txt'
        $p = & $lane ('run -Name selftest-wait -IgnoreOthers -NeedGB 99999 -MaxWaitMinutes 0 -Cmd "echo should-not-run"') $o
        $out = & $readOut $o
        & $check 'gives up waiting with exit code 75 and runs nothing' ($p.ExitCode -eq 75 -and $out -notmatch 'should-not-run' ) ("exit $($p.ExitCode)")

        # 14. A lane run inside a laned job does not wait for itself.
        $o = Join-Path $tmp 'nested.txt'
        $inner = 'powershell -NoProfile -ExecutionPolicy Bypass -File \"' + $self + '\" run -Name selftest-inner -NeedGB 0.01 -Cmd \"set /a 1234+4321 & exit /b 3\"'
        $p = & $lane ("run -Name selftest-outer $common -MaxWaitMinutes 1 -Cmd ""$inner""") $o
        $out = & $readOut $o
        & $check 'a lane run inside a laned job runs straight away' ($p.ExitCode -eq 3 -and $out -match '5555') ("exit $($p.ExitCode)")

        # 15. Brackets and "&" in a command are left alone.
        $o = Join-Path $tmp 'parens.txt'
        $p = & $lane ("run -Name selftest-parens $common -Cmd ""echo (a) & echo b)""") $o
        $out = & $readOut $o
        & $check 'runs a command with unbalanced brackets as typed' ($p.ExitCode -eq 0 -and $out -match '\(a\)' -and $out -match '(?m)^b\)') ("exit $($p.ExitCode)")

        # 16. Output piped to a file keeps its characters, even on an old-style console code page.
        $sample = [string][char]0x00B7 + [char]0x2713 + [char]0x00E9
        [System.IO.File]::WriteAllText((Join-Path $tmp 'chars.txt'), "chars:$sample`r`n", (New-Object System.Text.UTF8Encoding($false)))
        $o = Join-Path $tmp 'utf8.txt'
        $cp0 = 0
        try { $cp0 = [Console]::OutputEncoding.CodePage } catch { }
        $upsi = New-Object System.Diagnostics.ProcessStartInfo
        $upsi.FileName = $env:ComSpec
        $upsi.Arguments = '/d /s /c "chcp 437 >nul & "' + $ps + '" -NoProfile -ExecutionPolicy Bypass -File "' + $self + '" run -Name selftest-utf8 ' + $common + ' -Cmd "type chars.txt" > "' + $o + '" 2>&1"'
        $upsi.UseShellExecute = $false
        $upsi.WorkingDirectory = $tmp
        $up = [System.Diagnostics.Process]::Start($upsi)
        $up.WaitForExit()
        if ($cp0 -gt 0) {
            $rpsi = New-Object System.Diagnostics.ProcessStartInfo
            $rpsi.FileName = $env:ComSpec
            $rpsi.Arguments = "/d /c chcp $cp0 >nul"
            $rpsi.UseShellExecute = $false
            $rp = [System.Diagnostics.Process]::Start($rpsi); $rp.WaitForExit()
        }
        $out = & $readOut $o
        & $check 'keeps special characters (like the check marks build tools print) when output goes to a file' ($out.Contains("chars:$sample"))

        # 17. The queue is empty afterwards.
        & $check 'leaves no tickets behind' ((Get-Queue).Count -eq 0)
    } finally {
        $script:StateDir = $state0
        $env:HEAVY_LANE_HOME = $home0
        $env:HEAVY_LANE_POLL_MS = $poll0
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
    $failed = @($results | Where-Object { -not $_.Ok }).Count
    Write-Host ''
    if ($failed -eq 0) {
        Write-Host ("All {0} checks passed. Heavy Lane works on this PC." -f $results.Count) -ForegroundColor Green
        return 0
    }
    Write-Host ("{0} of {1} checks failed." -f $failed, $results.Count) -ForegroundColor Red
    return 1
}

# ------------------------------------------------------------------ main --

function Show-Help {
    Write-Host @"

Heavy Lane $script:Version - one lane for heavy jobs on a low-memory Windows PC.

  heavy-lane status                         What is using memory, and is the lane free?
  heavy-lane run -Name <job> -- <command>   Run a heavy command through the lane.
  heavy-lane run -Name <job> -Cmd "<command line>"
  heavy-lane ledger                         What the lane has learned about each job.
  heavy-lane selftest                       Check that the lane works on this PC.

Options for run:
  -NeedGB <n>             Memory the job needs (default: learned, or $script:DefaultNeedGB GB the first time)
  -MaxRetries <n>         Retries after a memory crash (default 3)
  -MaxWaitMinutes <n>     Give up waiting after this long, exit code 75 (default 45)
  -RetryDelaySeconds <n>  Pause before a retry (default 20)
  -NoHeapCap              Do not cap Node.js heap size
  -IgnoreOthers           Do not wait for heavy jobs started outside the lane

$script:Credit
"@
}

$code = 0
if ($BadArg) { Write-Lane "Usage mistake: $BadArg." 'Red'; Show-Help; exit $script:ExitUsage }
if (@('status', 'run', 'ledger', 'selftest', 'version', 'help', '-h', '--help', '/?') -notcontains $Action) {
    Write-Lane "Unknown command '$Action'." 'Red'; Show-Help; exit $script:ExitUsage
}
switch ($Action) {
    'status' { $code = Invoke-Status }
    'run' { $code = Invoke-Run }
    'ledger' { $code = Invoke-LedgerView }
    'selftest' { $code = Invoke-Selftest }
    'version' { Write-Host "Heavy Lane $script:Version"; $code = 0 }
    default { Show-Help; $code = 0 }
}
exit $code
