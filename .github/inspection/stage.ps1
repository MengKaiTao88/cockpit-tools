$ErrorActionPreference = 'Stop'
$release = Join-Path $env:GITHUB_WORKSPACE "target/$env:WINDOWS_TARGET/release"
$packages = @(Get-ChildItem -LiteralPath (Join-Path $release 'bundle/nsis') -File -Filter '*-setup.exe')
if ($packages.Count -ne 1) { throw 'Expected one NSIS installer' }
$stage = New-Item -ItemType Directory -Path 'inspection-stage'
$setup = Copy-Item -LiteralPath $packages[0].FullName -Destination (Join-Path $stage.FullName 'candidate-setup.exe') -PassThru
Copy-Item -LiteralPath 'src/components/codex/inspection/build.json' -Destination $stage.FullName
node .github/inspection/check-payload.cjs dist $stage.FullName
if ($LASTEXITCODE -ne 0) { throw 'Blocked synthetic marker' }
$desktop = node .github/inspection/payload.cjs (Join-Path $release 'cockpit-tools.exe')
if ($LASTEXITCODE -ne 0 -or $desktop -notmatch '^[a-f0-9]{64}$') { throw 'Expected NSIS payload hash' }
"desktop=$desktop" >> $env:GITHUB_OUTPUT
"cli=$((Get-FileHash -LiteralPath (Join-Path $release 'cockpit-cli.exe')).Hash)" >> $env:GITHUB_OUTPUT
"installer=$((Get-FileHash -LiteralPath $setup.FullName).Hash)" >> $env:GITHUB_OUTPUT
"build=$((Get-FileHash -LiteralPath (Join-Path $stage.FullName 'build.json')).Hash)" >> $env:GITHUB_OUTPUT
"key=inspection-stage-$env:GITHUB_RUN_ID-$env:GITHUB_RUN_ATTEMPT" >> $env:GITHUB_OUTPUT
