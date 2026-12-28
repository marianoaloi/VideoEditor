<#
.SYNOPSIS
    Splits an audio file at the middle of each silence, using ffmpeg.

.DESCRIPTION
    Runs ffmpeg's silencedetect filter on the file, takes the midpoint of
    every detected silence as a cut point, then splits the file there
    without re-encoding (-c copy). The parts are written next to the input
    file as <name>_part_000<ext>, <name>_part_001<ext>, ...

.EXAMPLE
    .\split-on-silence.ps1 C:\audio\cloves.wav

.EXAMPLE
    .\split-on-silence.ps1 -Path .\cloves.wav -NoiseDb -35 -MinSilence 1
#>
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Path,

    # Level (in dB) below which audio counts as silence.
    [double]$NoiseDb = -30,

    # Minimum length (in seconds) of a silence to cut at.
    [double]$MinSilence = 1.3
)

$inv = [Globalization.CultureInfo]::InvariantCulture

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Error 'ffmpeg was not found on PATH.'
    exit 1
}
if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    Write-Error "File not found: $Path"
    exit 1
}

$file = Get-Item -LiteralPath $Path
$input_ = $file.FullName
$dir = $file.DirectoryName
# '%' is special in ffmpeg's output pattern, so escape it in the file name.
$base = $file.BaseName.Replace('%', '%%')
$outPattern = Join-Path $dir ("{0}_part_%03d{1}" -f $base, $file.Extension)

$filter = 'silencedetect=noise={0}dB:d={1}' -f $NoiseDb.ToString($inv), $MinSilence.ToString($inv)

Write-Host "Detecting silences in $input_ ..."
$log = ffmpeg -hide_banner -nostdin -i $input_ -af $filter -f null - 2>&1 |
    ForEach-Object { "$_" }
if ($LASTEXITCODE -ne 0) {
    $log | Select-Object -Last 10 | Write-Host
    Write-Error "ffmpeg failed while detecting silences (exit code $LASTEXITCODE)."
    exit 1
}

$times = @()
$start = $null
foreach ($line in $log) {
    if ($line -match 'silence_start:\s*(-?[\d.]+)') {
        $start = [double]::Parse($Matches[1], $inv)
    }
    elseif ($line -match 'silence_end:\s*([\d.]+)' -and $null -ne $start) {
        $end = [double]::Parse($Matches[1], $inv)
        $times += (($start + $end) / 2).ToString('F3', $inv)
        $start = $null
    }
}

if ($times.Count -eq 0) {
    Write-Host 'No silences found: nothing to split.'
    exit 0
}

Write-Host ("Cutting at {0} point(s): {1}" -f $times.Count, ($times -join ', '))
ffmpeg -hide_banner -nostdin -y -loglevel error -i $input_ -f segment `
    -segment_times ($times -join ',') -c copy $outPattern
if ($LASTEXITCODE -ne 0) {
    Write-Error "ffmpeg failed while splitting (exit code $LASTEXITCODE)."
    exit 1
}

Write-Host ("Wrote {0} part(s) to {1}" -f ($times.Count + 1), $dir)
