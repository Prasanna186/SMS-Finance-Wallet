$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'This initializer uses Windows DPAPI.' }
$root = Split-Path $PSScriptRoot -Parent
$directory = Join-Path $root '.signing'
$store = Join-Path $directory 'wallet-release.p12'
$passwordFile = Join-Path $directory 'release-password.xml'
if ((Test-Path $store) -or (Test-Path $passwordFile)) { throw 'Signing material already exists. It will not be overwritten.' }
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$bytes = [byte[]]::new(48)
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$password = [Convert]::ToBase64String($bytes)
$secure = ConvertTo-SecureString $password -AsPlainText -Force
$secure | Export-Clixml -LiteralPath $passwordFile
try {
    $env:WALLET_RELEASE_PASSWORD = $password
    & keytool -genkeypair -storetype PKCS12 -keystore $store -storepass:env WALLET_RELEASE_PASSWORD -keypass:env WALLET_RELEASE_PASSWORD -alias wallet-release -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=SMS Finance Wallet'
    if ($LASTEXITCODE -ne 0) { throw 'Key generation failed. The password file was retained for recovery.' }
} finally {
    Remove-Item Env:WALLET_RELEASE_PASSWORD -ErrorAction SilentlyContinue
    [Array]::Clear($bytes, 0, $bytes.Length)
    $password = $null
}
Write-Output 'Release key created locally. Make a portable encrypted backup using backup-release-key.ps1.'
