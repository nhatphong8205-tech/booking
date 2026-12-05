$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$utf8NoBom = New-Object System.Text.UTF8Encoding $false

$css = [IO.File]::ReadAllText((Join-Path $root 'styles.css'), $utf8NoBom)
$js = [IO.File]::ReadAllText((Join-Path $root 'app.js'), $utf8NoBom)

$htmlLines = @(
  '<!DOCTYPE html>',
  '<html lang="vi">',
  '<head>',
  '  <meta charset="UTF-8" />',
  '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
  '  <title>NAK Logistics – Hệ thống Quản lý Booking Nhà cung cấp Vận tải & Điều phối</title>',
  '  <link rel="preconnect" href="https://fonts.googleapis.com" />',
  '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
  '  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />',
  '  <style>',
  $css,
  '  </style>',
  '</head>',
  '<body>',
  '  <div id="app"></div>',
  '  <div id="modal-root"></div>',
  '  <div id="toast-root"></div>',
  '  <script>',
  $js,
  '  </script>',
  '</body>',
  '</html>'
)
$indexHtmlPath = Join-Path $root 'google-apps-script\Index.html'
[IO.File]::WriteAllText($indexHtmlPath, ($htmlLines -join "`r`n"), $utf8NoBom)
Write-Host "[OK] Bundled google-apps-script/Index.html ($((Get-Item $indexHtmlPath).Length) bytes)"

# Sync static web app files to booking-van-tai folder for Vercel / Cloudflare Domain deployment
$deployDir = "C:\Users\Nhat Phong\.gemini\antigravity\scratch\booking-van-tai"
if (Test-Path $deployDir) {
  Copy-Item (Join-Path $root 'index.html') (Join-Path $deployDir 'index.html') -Force
  Copy-Item (Join-Path $root 'styles.css') (Join-Path $deployDir 'styles.css') -Force
  Copy-Item (Join-Path $root 'app.js') (Join-Path $deployDir 'app.js') -Force
  Copy-Item (Join-Path $root 'apps-script-template.js') (Join-Path $deployDir 'apps-script-template.js') -Force
  Copy-Item (Join-Path $root 'vercel.json') (Join-Path $deployDir 'vercel.json') -Force
  Write-Host "[OK] Synced web app files to $deployDir"
}
