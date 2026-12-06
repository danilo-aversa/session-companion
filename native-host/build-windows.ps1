param(
 [Parameter(Mandatory=$true)][string]$Candidate,
 [string]$OutputDir="",
 [string]$StagedPreview=""
)
$ErrorActionPreference="Stop"
$root=(Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$stageRoot=$null
$publish=$null
Push-Location $root
try {
 $actual=(git rev-parse HEAD).Trim()
 if ($LASTEXITCODE -ne 0 -or $actual -ne $Candidate -or $Candidate -notmatch '^(?:[a-f0-9]{40}|[a-f0-9]{64})$') {throw "Checkout the exact reviewed candidate first"}
 if (git status --porcelain --untracked-files=no) {throw "Tracked working tree must be clean"}
 if (!$OutputDir) {$OutputDir=Join-Path $root ("host-dist-"+$Candidate.Substring(0,12))}
 $OutputDir=[IO.Path]::GetFullPath($OutputDir)
 if (Test-Path -LiteralPath $OutputDir) {throw "Use a fresh output directory; do not overwrite a prior package"}
 $nodeVersion=(node --version).Trim()
 $expectedNode=(Get-Content .nvmrc -Raw).Trim()
 if ($LASTEXITCODE -ne 0 -or $nodeVersion.TrimStart('v') -ne $expectedNode.TrimStart('v')) {throw "Use the exact Node version from .nvmrc"}
 $goVersion=(go version).Trim()
 if ($LASTEXITCODE -ne 0) {throw "Go toolchain required"}
 $stageRoot=Join-Path ([IO.Path]::GetTempPath()) ("sc-host-"+[guid]::NewGuid().ToString())
 New-Item -ItemType Directory -Path $stageRoot | Out-Null
 $stage=Join-Path $stageRoot "preview"
 if (!$StagedPreview) {
  npm ci
  if ($LASTEXITCODE -ne 0) {throw "npm ci failed"}
  npm run build
  if ($LASTEXITCODE -ne 0) {throw "Application build failed"}
  node scripts/prepare-preview.mjs $stage
  if ($LASTEXITCODE -ne 0) {throw "Public asset staging failed"}
 } else {
  # Only an exact, previously built candidate.json + dist is accepted; never repin an old artifact.
  $source=(Resolve-Path -LiteralPath $StagedPreview).Path
  New-Item -ItemType Directory -Path $stage | Out-Null
  Copy-Item -LiteralPath (Join-Path $source "candidate.json") $stage
  Copy-Item -LiteralPath (Join-Path $source "dist") $stage -Recurse
 }
 $meta=Get-Content (Join-Path $stage "candidate.json") -Raw | ConvertFrom-Json
 if ($meta.commit -ne $Candidate -or $meta.format -ne "sc-local-preview-v1") {throw "Staged candidate mismatch"}
 $index=@($meta.files | Where-Object {$_.path -eq "dist/index.html"})
 if ($index.Count -ne 1 -or $index[0].sha256 -notmatch '^[a-f0-9]{64}$') {throw "Index metadata missing"}
 $dist=Join-Path $stage "dist"
 $info=@{commit=$Candidate;classification="native-host-candidate-not-release";kitVersion=$meta.kitVersion;indexSha256=$index[0].sha256;hostedService="local-host"}|ConvertTo-Json
 [IO.File]::WriteAllText((Join-Path $dist "preview-info.json"),$info,(New-Object Text.UTF8Encoding($false)))
 # Archive only tracked native sources from the exact checkout; ignore stale assets.zip and outputs.
 $nativeZip=Join-Path $stageRoot "native-source.zip"
 git archive --format=zip "--output=$nativeZip" HEAD native-host
 if ($LASTEXITCODE -ne 0) {throw "Exact native source archive failed"}
 $native=Join-Path $stageRoot "source"
 Expand-Archive -LiteralPath $nativeZip -DestinationPath $native
 $payload=Join-Path $stageRoot "payload"
 New-Item -ItemType Directory -Path $payload | Out-Null
 Push-Location (Join-Path $native "native-host")
 try {
  go run ./cmd/pack $dist $Candidate assets.zip (Join-Path $stage "candidate.json")
  if ($LASTEXITCODE -ne 0) {throw "Asset packaging failed"}
  $oldOS=$env:GOOS; $oldArch=$env:GOARCH; $oldCGO=$env:CGO_ENABLED
  try {
   $env:GOOS="windows"; $env:GOARCH="amd64"; $env:CGO_ENABLED="0"
   go build -trimpath -ldflags "-s -w -H windowsgui" -o (Join-Path $payload "SessionCompanionHost-Setup.exe") .
   if ($LASTEXITCODE -ne 0) {throw "Native Host build failed"}
   Copy-Item (Join-Path $payload "SessionCompanionHost-Setup.exe") (Join-Path $payload "SessionCompanionHost.exe")
   Copy-Item -LiteralPath "private-firewall.ps1","README.md" -Destination $payload
  } finally {$env:GOOS=$oldOS; $env:GOARCH=$oldArch; $env:CGO_ENABLED=$oldCGO}
 } finally {Pop-Location}
 Copy-Item -LiteralPath (Join-Path $root "LICENSE") $payload
 # Include exact corresponding public source separately in the distribution, not the user's game directory.
 $sourceZip=Join-Path $payload "source.zip"
 git archive --format=zip "--output=$sourceZip" HEAD
 if ($LASTEXITCODE -ne 0) {throw "Corresponding source archive failed"}
 $build=@{format="sc-host-build-v1";candidate=$Candidate;indexSha256=$index[0].sha256;node=$nodeVersion;go=$goVersion;architecture="windows-amd64";classification="candidate-not-release";source="https://github.com/danilo-aversa/session-companion/tree/"+$Candidate}
 [IO.File]::WriteAllText((Join-Path $payload "BUILD.json"),($build|ConvertTo-Json),(New-Object Text.UTF8Encoding($false)))
 $sums=@(Get-ChildItem -LiteralPath $payload -File | Sort-Object Name | ForEach-Object {((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()+"  "+$_.Name)})
 [IO.File]::WriteAllLines((Join-Path $payload "SHA256SUMS.txt"),[string[]]$sums,(New-Object Text.UTF8Encoding($false)))
 # Prepare delivery beside its final path (same volume, including external Windows data drives).
 $parent=[IO.Path]::GetDirectoryName($OutputDir)
 New-Item -ItemType Directory -Path $parent -Force | Out-Null
 $publish=Join-Path $parent (".sc-host-publish-"+[guid]::NewGuid().ToString())
 New-Item -ItemType Directory -Path $publish | Out-Null
 $zipName="SessionCompanionHost-Windows-x64-"+$Candidate.Substring(0,12)+".zip"
 Compress-Archive -Path (Join-Path $payload "*") -DestinationPath (Join-Path $publish $zipName)
 $hash=(Get-FileHash -LiteralPath (Join-Path $publish $zipName) -Algorithm SHA256).Hash.ToLowerInvariant()
 [IO.File]::WriteAllText((Join-Path $publish ($zipName+".sha256")),($hash+"  "+$zipName+"`n"),(New-Object Text.UTF8Encoding($false)))
 Copy-Item -LiteralPath (Join-Path $payload "BUILD.json") $publish
 # Publish only a complete new output, never a partial or old installer.
 if (Test-Path -LiteralPath $OutputDir) {throw "Output directory appeared during build"}
 [IO.Directory]::Move($publish,$OutputDir)
 $publish=$null
 Write-Host "Candidate $Candidate"
 Write-Host "SHA256 $hash"
 Write-Host "Package $(Join-Path $OutputDir $zipName)"
} finally {
 Pop-Location
 if ($publish -and (Test-Path -LiteralPath $publish)) {Remove-Item -LiteralPath $publish -Recurse -Force}
 if ($stageRoot -and (Test-Path -LiteralPath $stageRoot)) {Remove-Item -LiteralPath $stageRoot -Recurse -Force}
}
