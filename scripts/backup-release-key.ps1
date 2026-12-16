param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$store = Join-Path $root '.signing/wallet-release.p12'
$passwordFile = Join-Path $root '.signing/release-password.xml'
if (Test-Path -LiteralPath $Destination) { throw 'Destination already exists.' }
$source = Import-Clixml -LiteralPath $passwordFile
$backup = Read-Host 'Enter a new password for the portable backup (at least 12 characters)' -AsSecureString
$confirmation = Read-Host 'Confirm the backup password' -AsSecureString
function Get-PlainTextForKeytool([Security.SecureString]$value) {
    return [System.Net.NetworkCredential]::new('', $value).Password
}
try {
    $backupText = Get-PlainTextForKeytool $backup
    if ($backupText.Length -lt 12 -or $backupText -ne (Get-PlainTextForKeytool $confirmation)) { throw 'Passwords must match and contain at least 12 characters.' }
    $env:WALLET_SOURCE_PASSWORD = Get-PlainTextForKeytool $source
    $env:WALLET_BACKUP_PASSWORD = $backupText
    & keytool -importkeystore -srckeystore $store -srcstoretype PKCS12 -srcstorepass:env WALLET_SOURCE_PASSWORD -srcalias wallet-release -destkeystore $Destination -deststoretype PKCS12 -deststorepass:env WALLET_BACKUP_PASSWORD -destkeypass:env WALLET_BACKUP_PASSWORD -noprompt
    if ($LASTEXITCODE -ne 0) { throw 'Portable backup failed.' }
    Write-Output 'Encrypted backup created. Store it and its password securely in separate locations.'
} finally {
    Remove-Item Env:WALLET_SOURCE_PASSWORD,Env:WALLET_BACKUP_PASSWORD -ErrorAction SilentlyContinue
    $backupText = $null
}
