$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    & cl /nologo /std:c++20 /EHsc /MT /Fe:inventory-uploader.exe inventory-uploader.cpp
    if($LASTEXITCODE -ne 0){throw 'C++ compilation failed.'}
    $package=Join-Path $PSScriptRoot 'client-build'
    New-Item -ItemType Directory -Path $package -Force | Out-Null
    Copy-Item -LiteralPath 'inventory-uploader.exe','inventory-upload.h','inventory-uploader.cpp','UPLOADER.md' -Destination $package -Force
    $downloads=Join-Path $PSScriptRoot '..\downloads'
    New-Item -ItemType Directory -Path $downloads -Force | Out-Null
    Compress-Archive -Path "$package\*" -DestinationPath "$downloads\inventory-uploader.zip" -Force
} finally {Pop-Location}
