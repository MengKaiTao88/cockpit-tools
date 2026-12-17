$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'This smoke test installs software on a disposable GitHub Windows runner only.'
}

function Assert-X64Application([string]$Path) {
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($Path))
    try {
        if ($reader.ReadUInt16() -ne 0x5A4D) { throw 'Missing MZ header' }
        $reader.BaseStream.Position = 0x3C
        $reader.BaseStream.Position = $reader.ReadUInt32()
        if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne 0x8664) {
            throw "Expected AMD64 PE payload in $Path"
        }
    } finally {
        $reader.Dispose()
    }
}

$release = Join-Path $env:GITHUB_WORKSPACE "target/$env:WINDOWS_TARGET/release"
$packages = @(Get-ChildItem -LiteralPath (Join-Path $release 'bundle/nsis') -File -Filter '*-setup.exe')
if ($packages.Count -ne 1) { throw "Expected one NSIS installer, found $($packages.Count)" }
$package = $packages[0]
$version = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
$short = $env:GITHUB_SHA.Substring(0, 12)
$dest = Join-Path $env:RUNNER_TEMP "inspection-$short"
if (Test-Path -LiteralPath $dest) { throw 'Expected a clean install directory' }
# NSIS requires /D last, without quotes, including when the path contains spaces.
$proc = Start-Process -FilePath $package.FullName -ArgumentList "/S /D=$dest" -WindowStyle Hidden -Wait -PassThru
if ($proc.ExitCode -ne 0) { throw "Preview install failed with exit code $($proc.ExitCode)" }
$payload = @(Get-ChildItem -LiteralPath $dest -Recurse -File -Filter '*.exe')
foreach ($file in @('cockpit-tools.exe', 'cockpit-cli.exe')) {
    $original = Join-Path $release $file
    $expected = (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash
    if ($file -eq 'cockpit-tools.exe') {
        $expected = node .github/inspection/payload.cjs $original
        if ($LASTEXITCODE -ne 0) { throw 'Cannot determine expected NSIS payload hash' }
    }
    $matching = @($payload | Where-Object { (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash -eq $expected })
    if (!$matching.Count) { throw "Missing or changed payload for $file" }
    Assert-X64Application $matching[0].FullName
    Write-Output "Verified installed x64 payload: $file"
}

$out = New-Item -ItemType Directory -Path 'inspection-output'
$name = "Cockpit-Inspection-Preview-$version-$short-x64-setup.exe"
$copy = Copy-Item -LiteralPath $package.FullName -Destination (Join-Path $out.FullName $name) -PassThru
$hash = (Get-FileHash -LiteralPath $copy.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $name" | Set-Content -LiteralPath (Join-Path $out.FullName 'SHA256SUMS.txt') -Encoding ascii
@(
    'UNSIGNED TEST BUILD. Use only in an isolated Windows environment.'
    'Do not use with real accounts or as an upgrade. Runtime data may be shared with Cockpit Tools.'
    "Base version: $version"
    "Source: $env:GITHUB_REPOSITORY@$env:GITHUB_SHA"
    "Run: $env:GITHUB_SERVER_URL/$env:GITHUB_REPOSITORY/actions/runs/$env:GITHUB_RUN_ID"
    "Target: $env:WINDOWS_TARGET"
    'Verified: silent NSIS installation, AMD64 app and CLI hashes. App not launched.'
    "SHA-256: $hash"
) | Tee-Object -FilePath (Join-Path $out.FullName 'BUILD.txt') | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY
