$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "native\BatteryAgent.cs"
$outDir = Join-Path $root "native\bin"
$outExe = Join-Path $outDir "BatteryAgent.exe"

if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

$fx = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$csc = Join-Path $fx "csc.exe"
if (-not (Test-Path $csc)) {
    throw "C# compiler not found at $csc"
}

$refs = @(
    "/r:$fx\System.Runtime.dll",
    "/r:$fx\System.Runtime.InteropServices.WindowsRuntime.dll"
)

$winMeta = "C:\Windows\System32\WinMetadata"
foreach ($winmd in @("Windows.Foundation.winmd", "Windows.Media.winmd", "Windows.Storage.winmd")) {
    $full = Join-Path $winMeta $winmd
    if (Test-Path $full) {
        $refs += "/r:$full"
    }
}

& $csc /nologo /optimize+ /target:exe /out:$outExe @refs $src
if ($LASTEXITCODE -ne 0) {
    throw "Failed to compile BatteryAgent.cs"
}

Write-Host "Built $outExe"
