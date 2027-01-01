#Requires -Version 7.0
# Read-only cross-check for local Windows packages. A package manifest alone
# cannot detect a mixture of SDK builds if it recorded the wrong file.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$BuildDirectory,
    [Parameter(Mandatory)][string]$PackageDirectory
)
$ErrorActionPreference='Stop'
function Read-PEImports([string]$FileName){
 $file=[IO.File]::OpenRead($FileName)
 try{
  $pe=[System.Reflection.PortableExecutable.PEReader]::new($file)
  if($pe.PEHeaders.CoffHeader.Machine -ne 'Amd64'){throw "Expected an x64 binary: $FileName"}
  $header=$pe.PEHeaders.PEHeader
  foreach($kind in 'ImportTableDirectory','DelayImportTableDirectory'){
   $dir=$header.$kind
   if(!$dir.RelativeVirtualAddress){continue}
   $delay=$kind -eq 'DelayImportTableDirectory'
   $r=$pe.GetSectionData($dir.RelativeVirtualAddress).GetReader()
   $stride=if($delay){32}else{20}
   for($i=0;$i -lt $dir.Size;$i+=$stride){
    if($delay){$r.Offset=$i;$flag=$r.ReadUInt32()}else{$r.Offset=$i+12}
    $n=$r.ReadUInt32()
    if(!$n){break}
    if($delay -and !($flag -band 1)){$n-=$header.ImageBase}
    $name=$pe.GetSectionData([int]$n).GetReader()
    $data=[Text.StringBuilder]::new()
    while(($ch=$name.ReadByte()) -ne 0){if($data.Length -gt 248 -or $ch -ge 128){throw 'Invalid import'};[void]$data.Append([char]$ch)}
    $name=$data.ToString()
    if($name -notmatch '^[\w.-]+\.dll$'){throw "Unexpected import name"}
    [pscustomobject]@{Module=[IO.Path]::GetFileName($FileName);Library=$name.ToLowerInvariant();Delay=$delay}
   }
  }
 }finally{if($pe){$pe.Dispose()};$file.Dispose()}
}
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
$crtEntry=@(Select-String -LiteralPath $cache -Pattern '^XMIND_MSVC_CRT_DIR:INTERNAL=(.+)$')
if($crtEntry.Count -ne 1){throw 'Expected a configured x64 Visual C++ redistributable directory.'}
$crtRoot=$crtEntry[0].Matches[0].Groups[1].Value.Trim()
if(-not [IO.Path]::IsPathFullyQualified($crtRoot)){throw 'The CRT path must be absolute.'}
$crt=@('msvcp140.dll','msvcp140_atomic_wait.dll','vcruntime140.dll','vcruntime140_1.dll')
foreach($name in $crt){
    $expected=(Get-FileHash -LiteralPath (Join-Path $crtRoot $name)).Hash
    $actual=(Get-FileHash -LiteralPath (Join-Path $package $name)).Hash
    if($actual -ne $expected -or $actual -ne $record.files[$name]){throw "Redistributable or manifest mismatch for $name"}
}
$appDlls=$crt+@('xlang3_runtime.dll')
foreach($file in Get-ChildItem -LiteralPath $package -File -Filter '*.dll' -Force){
    if($file.Name -notin $appDlls){throw "Unexpected app-local DLL: $($file.Name)"}
}
# Check normal and delay imports without loading any binary or searching PATH.
# Only Windows components and API sets may be supplied by the operating system.
$windows=@('advapi32.dll','bcrypt.dll','bcryptprimitives.dll','crypt32.dll','dbghelp.dll','iphlpapi.dll',
    'kernel32.dll','normaliz.dll','ntdll.dll','ole32.dll','oleaut32.dll','shell32.dll','user32.dll',
    'winhttp.dll','ws2_32.dll','wtsapi32.dll','ucrtbase.dll','gdi32.dll','secur32.dll','kernelbase.dll')
$binaries=@('xmind.exe')+$crt+@($files | Where-Object {$_ -match '\.(exe|dll)$'})
foreach($name in $binaries){
    $path=Join-Path $package $name
    if((Get-FileHash -LiteralPath $path).Hash -ne $record.files[$name]){throw "Manifest mismatch for $name"}
    foreach($import in Read-PEImports $path){
        if($import.Library -in $appDlls -or $import.Library -in $windows -or $import.Library -match '^(api|ext)-ms-win-'){continue}
        throw "Unaccounted import $($import.Library) in $name"
    }
}
"Verified $($files.Count) xlang3 SDK files, $($crt.Count) redistributables and imports of $($binaries.Count) x64 binaries."
