param(
    [Parameter(Mandatory=$true)][string]$UnsignedApk,
    [Parameter(Mandatory=$true)][string]$ApkSigner,
    [string]$Output = 'release-output/sms-finance-wallet.apk'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$store = Join-Path $root '.signing/wallet-release.p12'
$secret = Import-Clixml -LiteralPath (Join-Path $root '.signing/release-password.xml')
if (!(Test-Path -LiteralPath $UnsignedApk) -or !(Test-Path -LiteralPath $ApkSigner) -or !(Test-Path -LiteralPath $store)) { throw 'APK, apksigner or release key is missing.' }
$outputPath = [System.IO.Path]::GetFullPath($Output)
if (Test-Path -LiteralPath $outputPath) { throw 'Output already exists. Choose a new output path.' }
New-Item -ItemType Directory -Path (Split-Path $outputPath -Parent) -Force | Out-Null
try {
    $env:WALLET_RELEASE_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    & $ApkSigner sign --ks $store --ks-key-alias wallet-release --ks-pass env:WALLET_RELEASE_PASSWORD --key-pass env:WALLET_RELEASE_PASSWORD --out $outputPath $UnsignedApk
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
    & $ApkSigner verify --verbose --print-certs $outputPath
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    Get-FileHash -LiteralPath $outputPath -Algorithm SHA256
} finally {
    Remove-Item Env:WALLET_RELEASE_PASSWORD -ErrorAction SilentlyContinue
}
