# Installs the Chestnut layout into Herdr's home on Windows (macOS and Linux: install.sh).
#   powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1            copy the mods, layout and themes, then check the mods
#   ... install.ps1 -Switch        also switch the Herdr window to Chestnut
#   ... install.ps1 -ResetLayout   replace an installed Chestnut layout (normally kept: the Cells view writes to it)
#   ... install.ps1 -HerdrHome <folder>   Herdr's home, if it isn't found by itself
# Re-running it updates the mods and themes. It never touches other layouts, settings.json or keys.json.
param([switch]$Switch, [switch]$ResetLayout, [string]$HerdrHome)
$ErrorActionPreference = "Stop"
$src = Join-Path $PSScriptRoot "chestnut"
# herdr-app is a windowed program: PowerShell only waits for it, and sees its exit code, when its output is piped.
$cli = Get-Command herdr-app -ErrorAction SilentlyContinue
if (-not $cli -and $env:LOCALAPPDATA) {
  # Herdr's usual folder, which isn't always on PATH (this only changes PATH for this run).
  $usual = Join-Path $env:LOCALAPPDATA "Programs\herdr-app"
  if (Test-Path (Join-Path $usual "herdr-app.exe")) {
    $env:Path += ";$usual"
    $cli = Get-Command herdr-app -ErrorAction SilentlyContinue
  }
}

# Herdr's home: -HerdrHome, $env:HERDR_APP_HOME, the "Home:" line of `herdr-app --help`, else the usual spots.
function Find-HerdrHome {
  if ($HerdrHome) { return $HerdrHome }
  if ($env:HERDR_APP_HOME) { return $env:HERDR_APP_HOME }
  if ($cli) {
    foreach ($line in ((& herdr-app --help | Out-String) -split "\r?\n")) {
      if ($line -match '^Home:\s*(\S+)') {
        $h = $Matches[1]
        if ($h -like '~*') { $h = Join-Path $HOME ($h.Substring(1).TrimStart('/', '\')) }
        return $h
      }
    }
  }
  foreach ($c in @((Join-Path $HOME ".config\herdr-app"), (Join-Path $env:APPDATA "herdr-app"), (Join-Path $env:LOCALAPPDATA "herdr-app"))) {
    if ($c -and (Test-Path $c)) { return $c }
  }
  return (Join-Path $HOME ".config\herdr-app")
}

$herdr = Find-HerdrHome
if (-not (Test-Path $herdr)) {
  Write-Host "No Herdr home at $herdr. Open the Herdr app once first, or pass -HerdrHome <folder>."
  exit 1
}

# The mods: replaced whole, so files removed in a new version go too.
foreach ($m in @("chestnut", "chestnut-files", "chestnut-changes")) {
  $dst = Join-Path $herdr "mods\$m"
  if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
  New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
  Copy-Item -Recurse (Join-Path $src "mods\$m") $dst
}
New-Item -ItemType Directory -Force (Join-Path $herdr "layouts"), (Join-Path $herdr "themes") | Out-Null
Copy-Item (Join-Path $src "themes\chestnut*.json") (Join-Path $herdr "themes") -Force
Copy-Item (Join-Path $src "layouts\chestnut.svg") (Join-Path $herdr "layouts") -Force
$layout = Join-Path $herdr "layouts\chestnut.json"
if ($ResetLayout -or -not (Test-Path $layout)) {
  Copy-Item (Join-Path $src "layouts\chestnut.json") $layout -Force
  Write-Host "layout: installed layouts\chestnut.json"
} else {
  Write-Host "layout: kept your layouts\chestnut.json (use -ResetLayout to replace it)"
  # 1.0.1: the Changes slot uses Chestnut's copy, which follows the folder picked in Files.
  $text = [IO.File]::ReadAllText($layout)
  if ($text -match '"mod":\s*"changes"') {
    [IO.File]::WriteAllText($layout, ($text -replace '"mod":\s*"changes"', '"mod": "chestnut-changes"'))
    Write-Host "layout: the Changes panel now follows the Files panel's folder"
  }
}

if ($cli) {
  $failed = $false
  foreach ($m in @("chestnut", "chestnut-files", "chestnut-changes")) {
    & herdr-app check (Join-Path $herdr "mods\$m") | Out-Host
    if ($LASTEXITCODE -ne 0) { $failed = $true }
  }
  if ($failed) { Write-Host "A mod check failed (above)."; exit 1 }
  if ($Switch) {
    & herdr-app do layout.switch --name chestnut | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Host "switched to Chestnut" }
    else { Write-Host "couldn't switch: is Herdr open? Pick Chestnut in Herdr's Settings (Layout)." }
  }
} else {
  Write-Host "herdr-app isn't on PATH, so the mods weren't checked. Open Herdr and pick Chestnut in Settings (Layout)."
}
$version = if (Test-Path (Join-Path $PSScriptRoot "VERSION")) { (Get-Content (Join-Path $PSScriptRoot "VERSION")).Trim() } else { "(dev)" }
Write-Host "installed Chestnut $version into $herdr"
