# Builds an unsigned Tizen .wgt widget archive from tizen-app/
# For Samsung TV sideloading, sign the .wgt using Tizen Studio / `tizen package -t wgt -s <profile>`
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$appDir = Join-Path $root 'tizen-app'
$distDir = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $distDir -Force | Out-Null

$zipPath = Join-Path $distDir 'YTAdShieldTV.zip'
$wgtPath = Join-Path $distDir 'YTAdShieldTV.wgt'
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
if (Test-Path $wgtPath) { Remove-Item -Force $wgtPath }

Compress-Archive -Path (Join-Path $appDir '*') -DestinationPath $zipPath -Force
Rename-Item -Path $zipPath -NewName 'YTAdShieldTV.wgt'
Write-Output "[BUILD] Created Tizen Web App package: $wgtPath"
