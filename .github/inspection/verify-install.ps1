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

$package = Get-Item -LiteralPath 'inspection-stage/candidate-setup.exe'
if ((Get-FileHash -LiteralPath $package.FullName).Hash -ne $env:INSTALLER_HASH -or
    (Get-FileHash -LiteralPath 'inspection-stage/build.json').Hash -ne $env:BUILD_HASH) { throw 'Staging checksum mismatch' }
$build = Get-Content -Raw 'inspection-stage/build.json' | ConvertFrom-Json
$version = $build.baseline.TrimStart('v')
if ($build.commit -ne $env:FEATURE_SHA -or $build.signed -ne $false) { throw 'Unexpected preview metadata' }
$short = $build.commit.Substring(0, 12)
$dest = Join-Path $env:RUNNER_TEMP "inspection-$short"
if (Test-Path -LiteralPath $dest) { throw 'Expected a clean install directory' }
function Install-InspectionPreview([string]$Setup) {
    # NSIS requires /D last, without quotes, including when the path contains spaces.
    $proc = Start-Process -FilePath $Setup -ArgumentList "/S /D=$dest" -WindowStyle Hidden -Wait -PassThru
    if ($proc.ExitCode -ne 0) { throw "Preview install failed with exit code $($proc.ExitCode)" }
}
function Get-DesktopHash {
    $exe = @(Get-ChildItem -LiteralPath $dest -Recurse -File -Filter 'cockpit-tools.exe')
    if ($exe.Count -ne 1) { throw 'Expected one installed desktop executable' }
    return (Get-FileHash -LiteralPath $exe[0].FullName -Algorithm SHA256).Hash
}
$rollback = 'No retained earlier installer. Upgrade and rollback not tested.'
if ($env:PRIOR_SETUP) {
    Install-InspectionPreview $env:PRIOR_SETUP
    $priorHash = Get-DesktopHash
    $env:COCKPIT_TOOLS_TEST_DATA_DIR = Join-Path $env:RUNNER_TEMP 'inspection-fixture-data'
    $data = New-Item -ItemType Directory -Path $env:COCKPIT_TOOLS_TEST_DATA_DIR
    $marker = [guid]::NewGuid().ToString()
    foreach ($file in @('settings.json','accounts.json','inspection-history.json')) {
        @{ sample = $marker } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $data.FullName $file)
    }
    function Assert-SyntheticData {
        foreach ($file in @('settings.json','accounts.json','inspection-history.json')) {
            $content = Get-Content -Raw -LiteralPath (Join-Path $data.FullName $file) | ConvertFrom-Json
            if ($content.sample -ne $marker) { throw 'Synthetic data changed' }
        }
    }
}
Install-InspectionPreview $package.FullName
$payload = @(Get-ChildItem -LiteralPath $dest -Recurse -File -Filter '*.exe')
foreach ($file in @('cockpit-tools.exe', 'cockpit-cli.exe')) {
    $expected = if ($file -eq 'cockpit-tools.exe') { $env:DESKTOP_HASH } else { $env:CLI_HASH }
    $matching = @($payload | Where-Object { (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash -eq $expected })
    if (!$matching.Count) { throw "Missing or changed payload for $file" }
    Assert-X64Application $matching[0].FullName
    if ($file -eq 'cockpit-tools.exe') {
        $desktopPath = $matching[0].FullName
        $desktopHash = $expected
    }
    Write-Output "Verified installed x64 payload: $file"
}

node .github/inspection/check-payload.cjs $dest $package.DirectoryName
if ($LASTEXITCODE -ne 0) { throw 'Preview failed canary scan' }
./scripts/release/verify-embedded-frontend.ps1 -Executable $desktopPath -ExpectedSha256 $desktopHash -EvidenceRoot $env:RUNNER_TEMP
node .github/inspection/desktop-test.mjs $desktopPath --personal
if ($LASTEXITCODE -ne 0) { throw 'Installed desktop workflow failed' }
node .github/inspection/pack-personal.cjs $desktopPath
if ($LASTEXITCODE -ne 0) { throw 'Personal desktop package failed' }
if ($env:PRIOR_SETUP) {
    Assert-SyntheticData
    if ((Get-DesktopHash) -eq $priorHash) { throw 'Installer did not replace the old desktop executable' }
    Install-InspectionPreview $env:PRIOR_SETUP
    if ((Get-DesktopHash) -ne $priorHash) { throw 'Rollback did not restore the prior executable' }
    Assert-SyntheticData
    $rollback = "Installer replacement and rollback from run $env:PRIOR_RUN verified. Synthetic files unchanged. No application migration tested."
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
    "Official: $($build.baseline)@$($build.upstream)"
    "Preview: $($build.version)"
    "Source: $env:GITHUB_REPOSITORY@$($build.commit)"
    "Run: $env:GITHUB_SERVER_URL/$env:GITHUB_REPOSITORY/actions/runs/$env:GITHUB_RUN_ID"
    "Target: $env:WINDOWS_TARGET"
    $rollback
    'Verified: silent NSIS installation, AMD64 app and CLI hashes, isolated WebView2 startup, production output canary scan.'
    'Installed UI: synthetic checks and retest, PNG comparison, masked login task, app restart with helper still running.'
    'Official controls: opened manual testing, history, add-account dialog and dashboard with both helpers online and offline.'
    "SHA-256: $hash"
) | Tee-Object -FilePath (Join-Path $out.FullName 'BUILD.txt') | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY
