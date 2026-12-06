param([Parameter(Mandatory=$true)][string]$Candidate,[string]$OutputDir="")
$ErrorActionPreference="Stop"
$root=(Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Push-Location $root
try {
  $actual=(git rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0 -or $actual -ne $Candidate -or $Candidate -notmatch '^(?:[a-f0-9]{40}|[a-f0-9]{64})$') { throw "Checkout the exact reviewed candidate first" }
  if (git status --porcelain --untracked-files=no) { throw "Tracked working tree must be clean" }
  if (!$OutputDir) {$OutputDir=Join-Path $root "host-dist"}
  $OutputDir=[IO.Path]::GetFullPath($OutputDir)
  New-Item -ItemType Directory -Force $OutputDir | Out-Null
  $stage=Join-Path ([IO.Path]::GetTempPath()) ("sc-host-"+[guid]::NewGuid().ToString())
  npm ci
  if ($LASTEXITCODE -ne 0) {throw "npm ci failed"}
  npm run build
  if ($LASTEXITCODE -ne 0) {throw "Application build failed"}
  node scripts/prepare-preview.mjs $stage
  if ($LASTEXITCODE -ne 0) {throw "Public asset staging failed"}
  $meta=Get-Content (Join-Path $stage "candidate.json") -Raw | ConvertFrom-Json
  if ($meta.commit -ne $Candidate) {throw "Staged candidate mismatch"}
  $index=$meta.files | Where-Object {$_.path -eq "dist/index.html"}
  if (!$index -or $index.sha256 -notmatch '^[a-f0-9]{64}$') {throw "Index metadata missing"}
  $dist=Join-Path $stage "dist"
  $info=@{commit=$Candidate;classification="native-host-candidate-not-release";kitVersion=$meta.kitVersion;indexSha256=$index.sha256;hostedService="local-host"}|ConvertTo-Json
  [IO.File]::WriteAllText((Join-Path $dist "preview-info.json"),$info,(New-Object Text.UTF8Encoding($false)))
  Push-Location $PSScriptRoot
  try {
    go run ./cmd/pack $dist $Candidate assets.zip
    if ($LASTEXITCODE -ne 0) {throw "Asset packaging failed"}
    $oldOS=$env:GOOS; $oldArch=$env:GOARCH; $oldCGO=$env:CGO_ENABLED
    try {
      $env:GOOS="windows"; $env:GOARCH="amd64"; $env:CGO_ENABLED="0"
      go build -trimpath -ldflags "-s -w -H windowsgui" -o (Join-Path $OutputDir "SessionCompanionHost-Setup.exe") .
      if ($LASTEXITCODE -ne 0) {throw "Native Host build failed"}
      Copy-Item (Join-Path $OutputDir "SessionCompanionHost-Setup.exe") (Join-Path $OutputDir "SessionCompanionHost.exe") -Force
      Copy-Item (Join-Path $PSScriptRoot "private-firewall.ps1") $OutputDir -Force
      Get-FileHash (Join-Path $OutputDir "SessionCompanionHost-Setup.exe") -Algorithm SHA256
    } finally { $env:GOOS=$oldOS; $env:GOARCH=$oldArch; $env:CGO_ENABLED=$oldCGO }
  } finally {Pop-Location}
} finally {Pop-Location}
