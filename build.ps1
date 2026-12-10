# Builds MudaeDashboard.exe (one file, no console) with the dashboard icon.
# Absolute paths: with --specpath, PyInstaller resolves relative ones from the build folder.
$ico = Join-Path $PSScriptRoot "icones\tauler.ico"
$web = Join-Path $PSScriptRoot "web"
$oc = Join-Path $PSScriptRoot "oc.html"
$oq = Join-Path $PSScriptRoot "oq.html"
$assets = Join-Path $PSScriptRoot "assets\icona-256.png"
python -m PyInstaller --onefile --noconsole --name MudaeDashboard --icon $ico `
  --add-data "$ico;icones" `
  --add-data "$web;web" `
  --add-data "$oc;." `
  --add-data "$oq;." `
  --add-data "$assets;assets" `
  --distpath $PSScriptRoot `
  --workpath (Join-Path $PSScriptRoot build) `
  --specpath (Join-Path $PSScriptRoot build) `
  (Join-Path $PSScriptRoot app.py)
