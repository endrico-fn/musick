<#
.SYNOPSIS
    One-line Windows installer and uninstaller for musick (x64 NSIS, current user).

.DESCRIPTION
    Downloads the latest (or specified) musick Windows x64 NSIS installer from
    GitHub Releases, verifies its SHA-256 checksum via SHA256SUMS.txt (with
    fallback to GitHub Releases API asset.digest), and installs silently (/S)
    for the current user without requiring elevation.

.EXAMPLE
    irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1 | iex

.EXAMPLE
    & ([scriptblock]::Create((irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1))) -Version v0.3.0

.EXAMPLE
    & ([scriptblock]::Create((irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1))) -Uninstall
#>
param(
    [string]$Version = "latest",
    [switch]$Interactive,
    [switch]$Uninstall
)

& {
    Set-StrictMode -Version Latest
    $ErrorActionPreference = 'Stop'

    $userAgent = 'musick-installer'
    $uninstallRegistryPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'

    function Write-Info {
        param([string]$Message)
        Write-Host "==> $Message"
    }

    function Write-Ok {
        param([string]$Message)
        Write-Host "[ok] $Message" -ForegroundColor Green
    }

    function Write-Warn {
        param([string]$Message)
        Write-Host "[warn] $Message" -ForegroundColor Yellow
    }

    function Enable-Tls12 {
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        } catch {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        }
    }

    function Assert-PlatformAndArchitecture {
        if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
            throw "Unsupported OS: $([System.Environment]::OSVersion.Platform). This installer supports Windows x64 only."
        }

        $procArch = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE')
        $wowArch = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITEW6432')
        $effectiveArch = if (-not [string]::IsNullOrWhiteSpace($wowArch)) { $wowArch } else { $procArch }

        if ($effectiveArch -ine 'AMD64') {
            throw "Unsupported architecture: '$effectiveArch'. musick Windows builds currently require 64-bit x64 (AMD64) Windows."
        }
    }

    function Assert-HttpUrl {
        param(
            [string]$Url,
            [string]$Label
        )
        if ([string]::IsNullOrWhiteSpace($Url)) {
            throw "$Label URL is empty."
        }
        [System.Uri]$parsedUri = $null
        if (-not [System.Uri]::TryCreate($Url, [System.UriKind]::Absolute, [ref]$parsedUri)) {
            throw "Refusing invalid $Label URL: $Url"
        }
        $isHttp = ($parsedUri.Scheme -eq 'https') -or ($parsedUri.Scheme -eq 'http')
        if (-not $isHttp -or [string]::IsNullOrWhiteSpace($parsedUri.Host)) {
            throw "Refusing non-HTTP(S) $Label URL: $Url"
        }
    }

    function Assert-SafeTag {
        param([string]$Tag)
        if ([string]::IsNullOrWhiteSpace($Tag)) {
            throw "Release tag must not be empty."
        }
        if ($Tag -notmatch '^[A-Za-z0-9][A-Za-z0-9._+-]*$' -or $Tag.Contains('..')) {
            throw "Refusing invalid release tag: $Tag"
        }
    }

    function Assert-SafeFileName {
        param([string]$Name)
        if ([string]::IsNullOrWhiteSpace($Name)) {
            throw "Release asset filename must not be empty."
        }
        if ($Name -eq '.' -or $Name -eq '..' -or $Name.Contains('..') -or $Name -match '[\\/:\*\?"<>\|]') {
            throw "Refusing invalid release asset filename: $Name"
        }
    }

    function Get-Sha256FromSumsFile {
        param(
            [string]$SumsPath,
            [string]$TargetName
        )
        $lines = [System.IO.File]::ReadAllLines($SumsPath)
        foreach ($rawLine in $lines) {
            $line = $rawLine.TrimEnd("`r")
            if ($line -match '^([0-9a-fA-F]{64})[ \t]+\*?(?:\./)?(.+)$') {
                $hash = $Matches[1].ToLowerInvariant()
                $name = $Matches[2]
                if ($name -ceq $TargetName) {
                    return $hash
                }
            }
        }
        return $null
    }

    function Find-MusickUninstallEntry {
        $entries = @(Get-ItemProperty -Path $uninstallRegistryPath -ErrorAction SilentlyContinue)
        foreach ($entry in $entries) {
            if ($null -eq $entry) {
                continue
            }
            $displayName = $null
            if ($null -ne $entry.PSObject.Properties['DisplayName'] -and $entry.DisplayName -is [string]) {
                $displayName = $entry.DisplayName
            }
            $childName = $null
            if ($null -ne $entry.PSObject.Properties['PSChildName'] -and $entry.PSChildName -is [string]) {
                $childName = $entry.PSChildName
            }
            if ($displayName -ieq 'musick' -or $childName -ieq 'musick') {
                if ($null -ne $entry.PSObject.Properties['UninstallString'] -and
                    $entry.UninstallString -is [string] -and
                    -not [string]::IsNullOrWhiteSpace($entry.UninstallString)) {
                    return $entry
                }
            }
        }
        return $null
    }

    function Split-UninstallCommand {
        param([string]$RawCommand)
        $trimmed = $RawCommand.Trim()
        if ([string]::IsNullOrWhiteSpace($trimmed)) {
            throw "Registry UninstallString for musick is empty."
        }

        if ($trimmed -match '^"([^"]+)"(?:\s+(.*))?$') {
            $filePath = $Matches[1]
            $extraArgs = if ($Matches.ContainsKey(2) -and $null -ne $Matches[2]) { $Matches[2].Trim() } else { '' }
            return [PSCustomObject]@{
                FilePath  = $filePath
                Arguments = $extraArgs
            }
        }

        if (Test-Path -LiteralPath $trimmed -PathType Leaf -ErrorAction SilentlyContinue) {
            return [PSCustomObject]@{
                FilePath  = $trimmed
                Arguments = ''
            }
        }

        if ($trimmed -match '^(.+?\.exe)(?:\s+(.*))?$') {
            $filePath = $Matches[1].Trim()
            $extraArgs = if ($Matches.ContainsKey(2) -and $null -ne $Matches[2]) { $Matches[2].Trim() } else { '' }
            return [PSCustomObject]@{
                FilePath  = $filePath
                Arguments = $extraArgs
            }
        }

        throw "Could not parse UninstallString for musick: $trimmed"
    }

    function Invoke-MusickUninstall {
        param([bool]$UseInteractive)
        Write-Info "Looking up musick installation in HKCU uninstall registry..."
        $entry = Find-MusickUninstallEntry
        if ($null -eq $entry) {
            throw "Could not find a current-user musick installation under $uninstallRegistryPath."
        }

        $parsed = Split-UninstallCommand -RawCommand $entry.UninstallString
        if (-not (Test-Path -LiteralPath $parsed.FilePath -PathType Leaf)) {
            throw "Uninstaller executable not found: $($parsed.FilePath)"
        }

        if (-not [string]::IsNullOrWhiteSpace($parsed.Arguments)) {
            $argValue = if ($UseInteractive) { $parsed.Arguments } else { "$($parsed.Arguments) /S" }
            Write-Info "Running musick uninstaller..."
            $proc = Start-Process -FilePath $parsed.FilePath -ArgumentList $argValue -Wait -PassThru
        } elseif ($UseInteractive) {
            Write-Info "Launching interactive musick uninstaller..."
            $proc = Start-Process -FilePath $parsed.FilePath -Wait -PassThru
        } else {
            Write-Info "Uninstalling musick silently..."
            $proc = Start-Process -FilePath $parsed.FilePath -ArgumentList '/S' -Wait -PassThru
        }

        if ($null -eq $proc -or $proc.ExitCode -ne 0) {
            $exitCode = if ($null -ne $proc -and $null -ne $proc.ExitCode) { $proc.ExitCode } else { 'unknown' }
            throw "musick uninstaller exited with code $exitCode."
        }

        Write-Ok "musick has been uninstalled."
        Write-Info "Your library, downloads, and settings were preserved."
    }

    function Confirm-MusickInstall {
        $entry = Find-MusickUninstallEntry
        if ($null -ne $entry) {
            Write-Ok "Verified current-user uninstall entry in Windows Settings."
        } else {
            Write-Warn "Uninstall registry entry was not detected yet."
        }

        $programsDir = [Environment]::GetFolderPath('Programs')
        $shortcutCandidates = @()
        if (-not [string]::IsNullOrWhiteSpace($programsDir)) {
            $shortcutCandidates += (Join-Path -Path $programsDir -ChildPath 'musick.lnk')
            $musickFolder = Join-Path -Path $programsDir -ChildPath 'musick'
            $shortcutCandidates += (Join-Path -Path $musickFolder -ChildPath 'musick.lnk')
        }

        $foundShortcut = $null
        foreach ($candidate in $shortcutCandidates) {
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                $foundShortcut = $candidate
                break
            }
        }

        if ($null -ne $foundShortcut) {
            Write-Ok "Start Menu shortcut is ready: $foundShortcut"
        } else {
            Write-Warn "Start Menu shortcut was not found in '$programsDir'; you can also launch musick from its install folder."
        }
    }

    function Get-ReleaseApiUrl {
        param([string]$RequestedVersion)
        if ([string]::IsNullOrWhiteSpace($RequestedVersion) -or $RequestedVersion -ieq 'latest') {
            Write-Info "Resolving latest musick release..."
            return 'https://api.github.com/repos/endrico-fn/musick/releases/latest'
        }

        $normalized = $RequestedVersion.Trim()
        if ($normalized -match '^\d') {
            $normalized = "v$normalized"
        }
        Assert-SafeTag -Tag $normalized
        Write-Info "Resolving musick release $normalized..."
        return "https://api.github.com/repos/endrico-fn/musick/releases/tags/$normalized"
    }

    $previousProgressPreference = $ProgressPreference
    $tempDir = $null

    try {
        Assert-PlatformAndArchitecture

        if ($Uninstall) {
            Invoke-MusickUninstall -UseInteractive ([bool]$Interactive)
            return
        }

        Enable-Tls12
        $ProgressPreference = 'SilentlyContinue'

        $apiHeaders = @{
            'User-Agent' = $userAgent
            'Accept'     = 'application/vnd.github+json'
        }
        $downloadHeaders = @{
            'User-Agent' = $userAgent
        }

        $releaseApiUrl = Get-ReleaseApiUrl -RequestedVersion $Version
        $release = Invoke-RestMethod -Uri $releaseApiUrl -Headers $apiHeaders

        if ($null -eq $release -or $null -eq $release.PSObject.Properties['tag_name'] -or -not ($release.tag_name -is [string])) {
            throw "Release metadata from GitHub is missing tag_name."
        }
        $tagName = $release.tag_name
        Assert-SafeTag -Tag $tagName

        if ($null -eq $release.PSObject.Properties['assets'] -or $null -eq $release.assets) {
            throw "Release $tagName does not contain any assets."
        }
        $assets = @($release.assets)

        $installerAsset = $null
        $sumsAsset = $null
        foreach ($asset in $assets) {
            if ($null -eq $asset -or $null -eq $asset.PSObject.Properties['name'] -or -not ($asset.name -is [string])) {
                continue
            }
            if ($null -eq $sumsAsset -and $asset.name -ceq 'SHA256SUMS.txt') {
                $sumsAsset = $asset
            }
            if ($null -eq $installerAsset -and $asset.name -ilike '*_x64-setup.exe') {
                $installerAsset = $asset
            }
        }

        if ($null -eq $installerAsset) {
            throw "No Windows x64 NSIS installer (*_x64-setup.exe) was found in release $tagName."
        }

        $assetName = $installerAsset.name
        Assert-SafeFileName -Name $assetName

        if ($null -eq $installerAsset.PSObject.Properties['browser_download_url'] -or -not ($installerAsset.browser_download_url -is [string])) {
            throw "Asset '$assetName' in release $tagName is missing browser_download_url."
        }
        $assetUrl = $installerAsset.browser_download_url
        Assert-HttpUrl -Url $assetUrl -Label "installer asset"

        $tempRoot = [Environment]::GetEnvironmentVariable('TEMP')
        if ([string]::IsNullOrWhiteSpace($tempRoot)) {
            $tempRoot = [System.IO.Path]::GetTempPath()
        }
        $tempDir = Join-Path -Path $tempRoot -ChildPath ("musick-install-" + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

        $expectedSha = $null
        $checksumSource = $null

        if ($null -ne $sumsAsset -and
            $null -ne $sumsAsset.PSObject.Properties['browser_download_url'] -and
            $sumsAsset.browser_download_url -is [string]) {
            $sumsUrl = $sumsAsset.browser_download_url
            Assert-HttpUrl -Url $sumsUrl -Label "SHA256SUMS.txt"
            $sumsPath = Join-Path -Path $tempDir -ChildPath 'SHA256SUMS.txt'
            try {
                Invoke-WebRequest -Uri $sumsUrl -Headers $downloadHeaders -OutFile $sumsPath -UseBasicParsing
                $candidateSha = Get-Sha256FromSumsFile -SumsPath $sumsPath -TargetName $assetName
                if (-not [string]::IsNullOrWhiteSpace($candidateSha)) {
                    $expectedSha = $candidateSha
                    $checksumSource = 'SHA256SUMS.txt'
                }
            } catch {
                Write-Warn "Failed to read SHA256SUMS.txt ($($_.Exception.Message)); falling back to GitHub release digest."
            }
        }

        if ([string]::IsNullOrWhiteSpace($expectedSha)) {
            if ($null -ne $installerAsset.PSObject.Properties['digest'] -and
                $installerAsset.digest -is [string] -and
                $installerAsset.digest -match '^sha256:([0-9a-fA-F]{64})$') {
                $expectedSha = $Matches[1].ToLowerInvariant()
                $checksumSource = 'GitHub release digest'
            }
        }

        if ([string]::IsNullOrWhiteSpace($expectedSha)) {
            throw "No valid SHA-256 checksum found for '$assetName' in SHA256SUMS.txt or GitHub release metadata. Aborting installation."
        }

        $installerPath = Join-Path -Path $tempDir -ChildPath $assetName
        Write-Info "Downloading $assetName ($tagName)..."
        Invoke-WebRequest -Uri $assetUrl -Headers $downloadHeaders -OutFile $installerPath -UseBasicParsing

        Write-Info "Verifying SHA-256 checksum ($checksumSource)..."
        $actualSha = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualSha -cne $expectedSha) {
            throw "SHA-256 checksum mismatch for '$assetName'. Expected: $expectedSha. Actual: $actualSha."
        }
        Write-Ok "Checksum verified ($checksumSource)."

        if ($Interactive) {
            Write-Info "Launching interactive installer for musick $tagName..."
            $proc = Start-Process -FilePath $installerPath -Wait -PassThru
        } else {
            Write-Info "Installing musick $tagName silently for the current user..."
            $proc = Start-Process -FilePath $installerPath -ArgumentList '/S' -Wait -PassThru
        }

        if ($null -eq $proc -or $proc.ExitCode -ne 0) {
            $exitCode = if ($null -ne $proc -and $null -ne $proc.ExitCode) { $proc.ExitCode } else { 'unknown' }
            throw "musick installer exited with code $exitCode."
        }

        Write-Ok "musick $tagName installed successfully."
        Confirm-MusickInstall
    } finally {
        $ProgressPreference = $previousProgressPreference
        if ($null -ne $tempDir -and (Test-Path -LiteralPath $tempDir)) {
            Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}
