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

    function Write-Header {
        param([string]$Title)
        Write-Host ""
        Write-Host "musick - $Title" -ForegroundColor White
        Write-Host "--------------------------------------------" -ForegroundColor DarkGray
        Write-Host ""
    }

    function Write-Step {
        param(
            [string]$Index,
            [string]$Message
        )
        Write-Host "[$Index] $Message" -ForegroundColor Gray
    }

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

    function Format-ByteSize {
        param([long]$Bytes)
        if ($Bytes -ge 1048576) {
            return ('{0:F1} MB' -f ($Bytes / 1048576.0))
        }
        if ($Bytes -ge 1024) {
            return ('{0:F1} KB' -f ($Bytes / 1024.0))
        }
        return "$Bytes B"
    }

    function Format-TransferRate {
        param([double]$BytesPerSec)
        if ($BytesPerSec -ge 1048576.0) {
            return ('{0:F1} MB/s' -f ($BytesPerSec / 1048576.0))
        }
        if ($BytesPerSec -ge 1024.0) {
            return ('{0:F0} KB/s' -f ($BytesPerSec / 1024.0))
        }
        if ($BytesPerSec -gt 0.0) {
            return ('{0:F0} B/s' -f $BytesPerSec)
        }
        return '-- MB/s'
    }

    function Write-CliProgressBar {
        param(
            [long]$CurrentBytes,
            [long]$TotalBytes,
            [double]$ElapsedSeconds
        )
        if ($TotalBytes -le 0) {
            return
        }
        $barWidth = 28
        $clamped = if ($CurrentBytes -gt $TotalBytes) { $TotalBytes } else { $CurrentBytes }
        $pct = [int][Math]::Floor(($clamped * 100.0) / $TotalBytes)
        if ($pct -gt 100) { $pct = 100 }
        if ($pct -lt 0) { $pct = 0 }
        $filled = [int][Math]::Floor(($pct * $barWidth) / 100.0)
        $empty = $barWidth - $filled
        $bar = ('#' * $filled) + ('.' * $empty)
        $rateStr = if ($ElapsedSeconds -gt 0.0 -and $clamped -gt 0) {
            Format-TransferRate -BytesPerSec ($clamped / $ElapsedSeconds)
        } else {
            '-- MB/s'
        }
        $curStr = Format-ByteSize -Bytes $clamped
        $totStr = Format-ByteSize -Bytes $TotalBytes
        $line = ("`r  [{0}] {1,3}%  {2} / {3}  {4}   " -f $bar, $pct, $curStr, $totStr, $rateStr)
        Write-Host -NoNewline $line
    }

    function Invoke-DownloadWithProgress {
        param(
            [string]$Url,
            [string]$OutFile,
            [hashtable]$Headers
        )
        $isRedirected = $true
        try {
            $isRedirected = [Console]::IsOutputRedirected
        } catch {
            $isRedirected = $true
        }

        $maxAttempts = 3
        for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
            $resp = $null
            $inStream = $null
            $outStream = $null
            try {
                $req = [System.Net.HttpWebRequest]::Create($Url)
                $req.Method = 'GET'
                $req.AllowAutoRedirect = $true
                $req.Timeout = 30000
                $req.ReadWriteTimeout = 30000
                if ($Headers.ContainsKey('User-Agent')) {
                    $req.UserAgent = [string]$Headers['User-Agent']
                }
                if ($Headers.ContainsKey('Accept')) {
                    $req.Accept = [string]$Headers['Accept']
                }

                $resp = $req.GetResponse()
                $totalBytes = [long]$resp.ContentLength
                $inStream = $resp.GetResponseStream()
                $outStream = [System.IO.File]::Create($OutFile)
                $buffer = New-Object byte[] 65536
                [long]$downloaded = 0
                $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
                $lastUpdateMs = -1000.0
                $showBar = (-not $isRedirected) -and ($totalBytes -gt 0)

                while ($true) {
                    $read = $inStream.Read($buffer, 0, $buffer.Length)
                    if ($read -le 0) {
                        break
                    }
                    $outStream.Write($buffer, 0, $read)
                    $downloaded += $read
                    if ($showBar -and ($stopwatch.Elapsed.TotalMilliseconds - $lastUpdateMs) -ge 150.0) {
                        Write-CliProgressBar -CurrentBytes $downloaded -TotalBytes $totalBytes -ElapsedSeconds $stopwatch.Elapsed.TotalSeconds
                        $lastUpdateMs = $stopwatch.Elapsed.TotalMilliseconds
                    }
                }

                $stopwatch.Stop()
                if ($showBar) {
                    $finalTotal = if ($totalBytes -gt $downloaded) { $totalBytes } else { $downloaded }
                    Write-CliProgressBar -CurrentBytes $downloaded -TotalBytes $finalTotal -ElapsedSeconds $stopwatch.Elapsed.TotalSeconds
                    Write-Host ""
                }
                return
            } catch {
                if ($null -ne $outStream) { $outStream.Dispose(); $outStream = $null }
                if ($null -ne $inStream) { $inStream.Dispose(); $inStream = $null }
                if ($null -ne $resp) { $resp.Close(); $resp = $null }
                if (Test-Path -LiteralPath $OutFile) {
                    Remove-Item -LiteralPath $OutFile -Force -ErrorAction SilentlyContinue
                }
                if ($attempt -lt $maxAttempts) {
                    Write-Warn "Download attempt $attempt failed ($($_.Exception.Message)). Retrying..."
                    Start-Sleep -Seconds 2
                } else {
                    Write-Warn "Streaming download failed ($($_.Exception.Message)); falling back to Invoke-WebRequest."
                    Invoke-WebRequest -Uri $Url -Headers $Headers -OutFile $OutFile -UseBasicParsing
                    return
                }
            } finally {
                if ($null -ne $outStream) { $outStream.Dispose() }
                if ($null -ne $inStream) { $inStream.Dispose() }
                if ($null -ne $resp) { $resp.Close() }
            }
        }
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
        Write-Header "Windows Uninstaller"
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
            return 'https://api.github.com/repos/endrico-fn/musick/releases/latest'
        }

        $normalized = $RequestedVersion.Trim()
        if ($normalized -match '^\d') {
            $normalized = "v$normalized"
        }
        Assert-SafeTag -Tag $normalized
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

        Write-Header "Windows Installer (x64)"
        Enable-Tls12
        $ProgressPreference = 'SilentlyContinue'

        $apiHeaders = @{
            'User-Agent' = $userAgent
            'Accept'     = 'application/vnd.github+json'
        }
        $downloadHeaders = @{
            'User-Agent' = $userAgent
        }

        if ([string]::IsNullOrWhiteSpace($Version) -or $Version -ieq 'latest') {
            Write-Step "1/4" "Resolving latest musick release..."
        } else {
            Write-Step "1/4" "Resolving musick release $Version..."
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

        $assetSizeText = ''
        if ($null -ne $installerAsset.PSObject.Properties['size'] -and
            ($installerAsset.size -is [int] -or $installerAsset.size -is [long] -or $installerAsset.size -is [decimal] -or $installerAsset.size -is [double])) {
            $parsedSize = [long]$installerAsset.size
            if ($parsedSize -gt 0) {
                $assetSizeText = " ($(Format-ByteSize -Bytes $parsedSize))"
            }
        }
        Write-Ok "Found $tagName - $assetName$assetSizeText"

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
        Write-Step "2/4" "Downloading $assetName ($tagName)..."
        Invoke-DownloadWithProgress -Url $assetUrl -OutFile $installerPath -Headers $downloadHeaders

        Write-Step "3/4" "Verifying SHA-256 checksum ($checksumSource)..."
        $actualSha = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualSha -cne $expectedSha) {
            throw "SHA-256 checksum mismatch for '$assetName'. Expected: $expectedSha. Actual: $actualSha."
        }
        Write-Ok "Checksum verified ($checksumSource)."

        if ($Interactive) {
            Write-Step "4/4" "Installing musick $tagName (interactive)..."
            $proc = Start-Process -FilePath $installerPath -Wait -PassThru
        } else {
            Write-Step "4/4" "Installing musick $tagName (current user)..."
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
