# Run only when publishing, after the matching Windows release build.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$release = Join-Path $root 'src-tauri/target/release'
$binary = Get-Item -LiteralPath (Join-Path $release 'vialo.exe')
if ($binary.VersionInfo.ProductVersion -ne $version) { throw 'Build the matching release executable first.' }
$destination = Join-Path $release "bundle/nsis/Vialo_$($version)_x64-portable.zip"
Add-Type -AssemblyName System.IO.Compression.FileSystem
# An explicit allowlist keeps developer settings, credentials, drafts and runtime out of the ZIP.
$files = [ordered]@{
    'Vialo.exe' = $binary.FullName
    'portable.flag' = Join-Path $PSScriptRoot 'windows-portable/portable.flag'
    'README.txt' = Join-Path $PSScriptRoot 'windows-portable/README.txt'
    'LICENSE' = Join-Path $root 'LICENSE'
}
foreach ($file in $files.Values) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file" }
}
[System.IO.Directory]::CreateDirectory((Split-Path -Parent $destination)) | Out-Null
$temporary = "$destination.$([guid]::NewGuid()).tmp"
try {
    $zip = [System.IO.Compression.ZipFile]::Open($temporary, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($item in $files.GetEnumerator()) {
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $item.Value, $item.Key) | Out-Null
        }
    } finally { $zip.Dispose() }
    Move-Item -LiteralPath $temporary -Destination $destination -Force
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}
Get-FileHash -LiteralPath $destination -Algorithm SHA256
