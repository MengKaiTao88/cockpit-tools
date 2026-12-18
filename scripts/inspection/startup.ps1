param([ValidateSet('Protect','Backup','Unified','Original','Start')][string]$Action)
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'toSub2'
$base=Join-Path $root 'inspection-transitions'
if ($Action -eq 'Start') {
    $node=(Get-Content -LiteralPath (Join-Path $root 'deployment.json') -Raw -Encoding UTF8 | ConvertFrom-Json).node
    Start-Process -FilePath $node -ArgumentList ('"'+(Join-Path $base 'start.cjs')+'"') -WindowStyle Hidden -WorkingDirectory $base
    return
}
if ($Action -eq 'Protect') {
    Add-Type -AssemblyName System.Security
    $key=[Convert]::FromBase64String([Console]::ReadLine())
    if ($key.Length -ne 32) {throw 'Invalid length'}
    $wrapped=[Security.Cryptography.ProtectedData]::Protect($key,$null,'CurrentUser')
    $check=[Security.Cryptography.ProtectedData]::Unprotect($wrapped,$null,'CurrentUser')
    if([Convert]::ToBase64String($check) -cne [Convert]::ToBase64String($key)){throw 'Verification failed'}
    [Console]::Write([Convert]::ToBase64String($wrapped))
    return
}
$startup=[Environment]::GetFolderPath('Startup')
$wsh=New-Object -ComObject WScript.Shell
$unified=Join-Path $startup 'Cockpit-Inspection.lnk'
$store=Join-Path $base 'original-startup'
$paths=@((Join-Path $root 'manage.ps1'),(Join-Path $root 'cockpit-addon\manage.ps1'))
$managed=@(Get-ChildItem -LiteralPath $startup -Filter '*.lnk' |Where-Object {
    $link=$wsh.CreateShortcut($_.FullName)
    $argument=$link.Arguments
    ($paths | Where-Object { $argument.Contains($_) }) -and $argument -match '-Action\s+Start\b'
})
if ($Action -eq 'Backup') {
    if (Test-Path -LiteralPath $store) {throw 'Existing startup backup'}
    if ($managed.Count -ne 2 -or (Test-Path -LiteralPath $unified)) {throw 'Unrecognized startup'}
    New-Item -ItemType Directory -Path $store | Out-Null
    foreach($item in $managed){Copy-Item -LiteralPath $item.FullName -Destination $store}
    return
}
$original=@(Get-ChildItem -LiteralPath $store -Filter '*.lnk')
if ($original.Count -ne 2) {throw 'Incomplete startup backup'}
foreach($old in $original){
    $path=Join-Path $startup $old.Name
    if((Test-Path -LiteralPath $path) -and [Convert]::ToBase64String([IO.File]::ReadAllBytes($path)) -cne [Convert]::ToBase64String([IO.File]::ReadAllBytes($old.FullName))){throw 'Shortcut changed'}
}
$shellPath=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
if(Test-Path -LiteralPath $unified){
    $oldLink=$wsh.CreateShortcut($unified)
    if($oldLink.TargetPath -ine $shellPath -or
       $oldLink.Arguments -notmatch '^-NoProfile -NonInteractive -WindowStyle Hidden -File "([^"]+\\startup\.ps1)" -Action Start$'){
        throw 'Unrecognized shortcut'
    }
    # PowerShell can expand a short TEMP path when loading the script.
    $scriptDir=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($Matches[1]))
    $managedDir=[IO.Path]::GetFullPath((Join-Path $root 'cockpit-addon\inspection\managed'))
    if(-not [string]::Equals([IO.Path]::GetDirectoryName($scriptDir),$managedDir,[StringComparison]::OrdinalIgnoreCase)){
        throw 'Unrecognized shortcut'
    }
}
if($Action -eq 'Original'){
    foreach($old in $original){Copy-Item -LiteralPath $old.FullName -Destination $startup -Force}
    if(Test-Path -LiteralPath $unified){Remove-Item -LiteralPath $unified}
    return
}
$link=$wsh.CreateShortcut($unified)
$link.TargetPath=$shellPath
$link.Arguments='-NoProfile -NonInteractive -WindowStyle Hidden -File "'+(Join-Path $PSScriptRoot 'startup.ps1')+'" -Action Start'
$link.WorkingDirectory=$base
$link.WindowStyle=7
$link.Save()
foreach($old in $original){
   $path=Join-Path $startup $old.Name
   if(Test-Path -LiteralPath $path){Remove-Item -LiteralPath $path}
}
