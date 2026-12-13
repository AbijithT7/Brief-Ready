$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $projectRoot 'backend'
$frontendRoot = Join-Path $projectRoot 'frontend'
$pythonPath = Join-Path $backendRoot '.venv\Scripts\python.exe'

try {
    foreach ($proxyName in @('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY')) {
        $proxyValue = [Environment]::GetEnvironmentVariable($proxyName)
        if ($proxyValue -match '^https?://(?:127\.0\.0\.1|localhost):9/?$') {
            throw 'This terminal has the restricted agent proxy. Double-click start.cmd from Windows File Explorer instead.'
        }
    }
    if (!(Test-Path -LiteralPath $pythonPath)) { throw 'Backend environment missing. Follow the local setup in README.md first.' }
    if (!(Test-Path -LiteralPath (Join-Path $frontendRoot 'node_modules'))) { throw 'Frontend dependencies missing. Run npm ci in frontend first.' }

    $runLog = Join-Path ([System.IO.Path]::GetTempPath()) ('briefready-' + [guid]::NewGuid().ToString('N'))
    $apiProcess = Start-Process -FilePath $pythonPath -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000') -WorkingDirectory $backendRoot -WindowStyle Hidden -RedirectStandardOutput "$runLog.out.log" -RedirectStandardError "$runLog.err.log" -PassThru
    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        Start-Sleep -Milliseconds 500
        if ($apiProcess.HasExited) { throw (Get-Content "$runLog.err.log" -Raw) }
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/ready' -TimeoutSec 2
            if ($health.status -eq 'ok') { $ready = $true; break }
        } catch { }
    }
    if (!$ready) { throw "Backend startup failed. See $runLog.err.log" }
    Write-Host 'Current BriefReady: http://127.0.0.1:5187 - open this address in your browser.'
    Write-Host 'Keep this window open. Press Ctrl+C to stop.'
    $currentFrontend = $false
    try {
        $component = Invoke-WebRequest 'http://127.0.0.1:5187/src/components/BrandLogo.jsx' -UseBasicParsing -TimeoutSec 2
        $currentFrontend = $component.Content.Contains('briefready-pixel-logo.png')
    } catch { }
    if ($currentFrontend) {
        Write-Host 'Current frontend already running; backend is now ready.'
        Wait-Process -Id $apiProcess.Id
        exit 0
    }
    Set-Location $frontendRoot
    & npm.cmd --prefix $frontendRoot run dev -- --host 127.0.0.1 --port 5187 --strictPort --force
    if ($LASTEXITCODE -ne 0) { throw 'Frontend could not start. Check the error above.' }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
} finally {
    if ($apiProcess -and !$apiProcess.HasExited) { Stop-Process -Id $apiProcess.Id -ErrorAction SilentlyContinue }
}
