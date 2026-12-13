@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 or later first. & pause & exit /b 1)
if not exist node_modules\ws\package.json (
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (pause & exit /b 1)
)
powershell.exe -NoProfile -Command "if (!$env:DASHSCOPE_WORKSPACE_ID) { $env:DASHSCOPE_WORKSPACE_ID=Read-Host 'Bailian Workspace ID' }; if (!$env:DASHSCOPE_API_KEY) { $s=Read-Host 'Bailian API Key' -AsSecureString; $env:DASHSCOPE_API_KEY=[Net.NetworkCredential]::new('', $s).Password }; node relay.js; exit $LASTEXITCODE"
if errorlevel 1 pause
