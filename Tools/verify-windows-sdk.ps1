#Requires -Version 7.0
# Read-only cross-check for local Windows packages. A package manifest alone
# cannot detect a mixture of SDK builds if it recorded the wrong file.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$BuildDirectory,
    [Parameter(Mandatory)][string]$PackageDirectory
)
$ErrorActionPreference='Stop'
$cache=Join-Path $BuildDirectory 'CMakeCache.txt'
$entry=@(Select-String -LiteralPath $cache -Pattern '^AGENTFLOW_XLANG3_RUNTIME_DIR:[^=]+=(.+)$')
if($entry.Count -ne 1){throw 'Expected one configured xlang3 SDK runtime in the xMind build cache.'}
$sdkRoot=$entry[0].Matches[0].Groups[1].Value.Trim()
if(-not [IO.Path]::IsPathFullyQualified($sdkRoot)){throw 'The SDK runtime path must be absolute.'}
$sdkRoot=[IO.Path]::GetFullPath($sdkRoot)
$package=[IO.Path]::GetFullPath($PackageDirectory)
$record=Get-Content -LiteralPath (Join-Path $package 'native-runtime-manifest.json') -Raw | ConvertFrom-Json -AsHashtable
if($record.platform -ne 'win32' -or $record.arch -ne 'x64' -or $record.bridgeEnabled -ne $false){
    throw 'Expected a Windows x64 native package without a bridge.'
}
$files=@('xlang3.exe','xlang3_runtime.dll')
$modules=Join-Path $sdkRoot 'modules'
foreach($file in Get-ChildItem -LiteralPath $modules -File -Recurse -Force){
    $name=[IO.Path]::GetRelativePath($sdkRoot,$file.FullName).Replace('\','/')
    if($name -like '*.x3pkg.dll' -or $name -like '*.py' -or $name -like '*.dist-info/*'){
        $files+=$name
    }
}
foreach($required in 'modules/xlang_json.x3pkg.dll','modules/xlang_sqlite3.x3pkg.dll'){
    if($files -notcontains $required){throw "Configured xlang3 SDK is missing $required"}
}
foreach($file in Get-ChildItem -LiteralPath (Join-Path $package 'modules') -Recurse -Force -File -Filter '*.dll'){
    $name=[IO.Path]::GetRelativePath($package,$file.FullName).Replace('\','/')
    if($files -notcontains $name){throw "Unexpected native module in package: $name"}
}
foreach($name in $files){
    $expected=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $sdkRoot $name)).Hash
    $actual=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $package $name)).Hash
    if($actual -ne $expected){throw "Package differs from the configured xlang3 SDK: $name"}
    if($actual -ne $record.files[$name]){throw "Package manifest does not match $name"}
}
"Verified $($files.Count) xlang3 SDK files against CMake inputs and package manifest."
