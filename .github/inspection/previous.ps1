$ErrorActionPreference = 'Stop'
# Only take an earlier successful push from this repository and this workflow.
if ($env:GITHUB_REPOSITORY -ne 'MengKaiTao88/cockpit-tools') { throw 'Wrong repository' }
$api = "repos/$env:GITHUB_REPOSITORY/actions"
$runs = gh api "$api/workflows/inspection-windows.yml/runs?event=push&branch=feature%2Fcodex-auto-inspection&status=success&per_page=10" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Previous run lookup failed' }
foreach ($run in $runs.workflow_runs) {
    if ($run.head_repository.full_name -ne $env:GITHUB_REPOSITORY -or $run.head_sha -eq $env:FEATURE_SHA -or $run.id -ge [long]$env:GITHUB_RUN_ID) { continue }
    $artifacts = gh api "$api/runs/$($run.id)/artifacts" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Previous artifact lookup failed' }
    $name = "cockpit-inspection-preview-windows-x64-$($run.run_number)-$($run.run_attempt)"
    $archive = $artifacts.artifacts | Where-Object { $_.name -eq $name -and !$_.expired }
    if (!$archive) { continue }
    $dir = Join-Path $env:RUNNER_TEMP 'prior-preview'
    gh run download $run.id --repo $env:GITHUB_REPOSITORY --name $name --dir $dir
    if ($LASTEXITCODE -ne 0) { throw 'Previous preview download failed' }
    $files = @(Get-ChildItem -LiteralPath $dir -File -Filter '*-setup.exe')
    if ($files.Count -ne 1) { throw 'Unexpected previous preview' }
    $hash = (Get-FileHash -LiteralPath $files[0].FullName -Algorithm SHA256).Hash
    if ((Get-Content -Raw (Join-Path $dir 'SHA256SUMS.txt')).Trim() -ne "$hash  $($files[0].Name)") { throw 'Previous preview digest mismatch' }
    if (!(Get-Content -Raw (Join-Path $dir 'BUILD.txt')).Contains("Source: $env:GITHUB_REPOSITORY@$($run.head_sha)")) { throw 'Previous source mismatch' }
    "PRIOR_SETUP=$($files[0].FullName)" >> $env:GITHUB_ENV
    "PRIOR_RUN=$($run.id)" >> $env:GITHUB_ENV
    break
}
