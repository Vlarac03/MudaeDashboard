param(
  [switch]$Install,
  [switch]$SkipBuild
)
$ErrorActionPreference = "Stop"

# Builds MudaeDashboard (--onedir) into dist\MudaeDashboard\, compiles installer.iss if ISCC.exe is found,
# and with -Install installs directly into %LOCALAPPDATA%\Programs\MudaeDashboard\ with shortcuts.
$ico = Join-Path $PSScriptRoot "icones\tauler.ico"
$web = Join-Path $PSScriptRoot "web"
$oc = Join-Path $PSScriptRoot "oc.html"
$oq = Join-Path $PSScriptRoot "oq.html"
$assets = Join-Path $PSScriptRoot "assets\icona-256.png"
$dist = Join-Path $PSScriptRoot "dist"

$verLine = Select-String -Path (Join-Path $PSScriptRoot "mudae.py") -Pattern 'APP_VERSION\s*=\s*"([^"]+)"' | Select-Object -First 1
$ver = if ($verLine) { $verLine.Matches[0].Groups[1].Value } else { "2.0.10" }

if (-not $SkipBuild) {
  python -m PyInstaller --onedir --noconsole --noconfirm --name MudaeDashboard --icon $ico `
    --add-data "$ico;icones" `
    --add-data "$web;web" `
    --add-data "$oc;." `
    --add-data "$oq;." `
    --add-data "$assets;assets" `
    --distpath $dist `
    --workpath (Join-Path $PSScriptRoot build) `
    --specpath (Join-Path $PSScriptRoot build) `
    (Join-Path $PSScriptRoot app.py)
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

  $iscc = @((Get-Command iscc -ErrorAction SilentlyContinue | ForEach-Object Source),
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if ($iscc) {
    & $iscc "/DMyAppVersion=$ver" (Join-Path $PSScriptRoot "installer.iss")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }
}

if ($Install) {
  $srcDir = Join-Path $dist "MudaeDashboard"
  $appDir = Join-Path $env:LOCALAPPDATA "Programs\MudaeDashboard"
  $procs = Get-Process MudaeDashboard -ErrorAction SilentlyContinue
  if ($procs) {
    foreach ($p in $procs) { $null = $p.CloseMainWindow() }
    for ($i = 0; $i -lt 10; $i++) {
      Start-Sleep -Milliseconds 200
      if (-not (Get-Process MudaeDashboard -ErrorAction SilentlyContinue)) { break }
    }
    Get-Process MudaeDashboard -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Milliseconds 300
  }
  if (Test-Path $appDir) { Remove-Item $appDir -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $appDir | Out-Null
  Copy-Item (Join-Path $srcDir "*") $appDir -Recurse -Force

  $exe = Join-Path $appDir "MudaeDashboard.exe"
  $sh = New-Object -ComObject WScript.Shell
  $desktop = [Environment]::GetFolderPath("Desktop")
  $startMenu = [Environment]::GetFolderPath("Programs")
  foreach ($lnkPath in @((Join-Path $desktop "MudaeDashboard.lnk"), (Join-Path $startMenu "MudaeDashboard.lnk"))) {
    $lnk = $sh.CreateShortcut($lnkPath)
    $lnk.TargetPath = $exe
    $lnk.WorkingDirectory = $appDir
    $lnk.IconLocation = "$exe,0"
    $lnk.Save()
  }
  Write-Host "Installed to $appDir"
}
