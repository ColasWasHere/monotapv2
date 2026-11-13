[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$androidRoot = Join-Path $repoRoot 'android'
$signingProperties = Join-Path $androidRoot 'keystore.properties'
$bundledJdk = Join-Path $repoRoot '.jdks/jdk-21.0.13+9'

if (-not (Test-Path -LiteralPath $signingProperties -PathType Leaf)) {
    throw 'Configure the ignored android/keystore.properties with storeFile, storePassword, keyAlias, and keyPassword. Reuse the existing release key for updates.'
}

$previousJavaHome = $env:JAVA_HOME
$previousPath = $env:PATH
try {
    if (Test-Path -LiteralPath (Join-Path $bundledJdk 'bin/java.exe')) {
        $env:JAVA_HOME = $bundledJdk
    }
    if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin/java.exe'))) {
        throw 'Install JDK 21 and set JAVA_HOME before running this release build.'
    }
    $env:PATH = (Join-Path $env:JAVA_HOME 'bin') + [IO.Path]::PathSeparator + $previousPath
    $javaVersionProcess = New-Object System.Diagnostics.Process
    $javaVersionProcess.StartInfo = New-Object System.Diagnostics.ProcessStartInfo
    $javaVersionProcess.StartInfo.FileName = Join-Path $env:JAVA_HOME 'bin/java.exe'
    $javaVersionProcess.StartInfo.Arguments = '-version'
    $javaVersionProcess.StartInfo.UseShellExecute = $false
    $javaVersionProcess.StartInfo.CreateNoWindow = $true
    $javaVersionProcess.StartInfo.RedirectStandardOutput = $true
    $javaVersionProcess.StartInfo.RedirectStandardError = $true
    try {
        $javaVersionProcess.Start() | Out-Null
        $javaDetails = $javaVersionProcess.StandardOutput.ReadToEnd() + $javaVersionProcess.StandardError.ReadToEnd()
        $javaVersionProcess.WaitForExit()
        $javaVersionExitCode = $javaVersionProcess.ExitCode
    }
    finally { $javaVersionProcess.Dispose() }
    if ($javaVersionExitCode -ne 0 -or $javaDetails -notmatch 'version "21\.') {
        throw 'This Android project requires JDK 21. Set JAVA_HOME to a JDK 21 installation.'
    }

    Push-Location $repoRoot
    try {
        & npm.cmd run build:mobile
        if ($LASTEXITCODE -ne 0) { throw 'Mobile web build failed.' }
        & npx.cmd cap sync android
        if ($LASTEXITCODE -ne 0) { throw 'Capacitor Android sync failed.' }
    }
    finally { Pop-Location }

    Push-Location $androidRoot
    try {
        & .\gradlew.bat --no-daemon assembleRelease
        if ($LASTEXITCODE -ne 0) { throw 'Signed Android release build failed.' }
    }
    finally { Pop-Location }

    $releaseApk = Join-Path $androidRoot 'app/build/outputs/apk/release/app-release.apk'
    if (-not (Test-Path -LiteralPath $releaseApk -PathType Leaf)) {
        throw 'Release build completed without producing the expected APK.'
    }
    Write-Output "Signed release APK: $releaseApk"
    Get-FileHash -LiteralPath $releaseApk -Algorithm SHA256
}
finally {
    $env:JAVA_HOME = $previousJavaHome
    $env:PATH = $previousPath
}
