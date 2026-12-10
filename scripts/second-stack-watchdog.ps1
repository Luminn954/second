# SECOND Always-On Stack Watchdog (MySQL 8.4.3 + Apache/phpMyAdmin + FastAPI + Next.js)
# Runs detached from T3 Code / IDE via Windows Task Scheduler & Startup so DB and web never go down.

$ErrorActionPreference = "SilentlyContinue"

$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\SECOND_Stack_Watchdog_v1", [ref]$createdNew)
if (-not $createdNew) {
    exit 0
}

$projectRoot = "C:\Users\lutfi sakhi winardi\OneDrive\Documents\barang bekas"
$dedenRoot   = "C:\Users\lutfi sakhi winardi\OneDrive\Documents\Deden"
$backendDir  = Join-Path $projectRoot "backend"
$webDir      = Join-Path $projectRoot "web"
$logDir      = Join-Path $projectRoot "scripts\logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$mysqldExe   = "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqld.exe"
$mysqlIni    = "C:\laragon\bin\mysql\mysql-8.4.3-winx64\my.ini"
$httpdExe    = "C:\laragon\bin\apache\httpd-2.4.71-261112-Win64-VS18\bin\httpd.exe"
$pythonExe   = Join-Path $backendDir ".venv\Scripts\python.exe"
$nodeExe     = "C:\Program Files\nodejs\node.exe"
$nextBin     = Join-Path $webDir "node_modules\next\dist\bin\next"
$dedenNext   = Join-Path $dedenRoot "node_modules\next\dist\bin\next"
$watchLog    = Join-Path $logDir "watchdog.log"

function Write-WatchLog([string]$msg) {
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Add-Content -Path $watchLog -Value "[$ts] $msg" -Encoding UTF8
}

function Test-TcpPort([int]$port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $ar = $client.BeginConnect("127.0.0.1", $port, $null, $null)
        $ok = $ar.AsyncWaitHandle.WaitOne(700, $false)
        if ($ok -and $client.Connected) {
            $client.EndConnect($ar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Start-DetachedProc([string]$filePath, [string]$arguments, [string]$workDir, [string]$outLog, [string]$errLog) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $filePath
    $psi.Arguments = $arguments
    $psi.WorkingDirectory = $workDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    if ($outLog) {
        $psi.RedirectStandardOutput = $false
        $psi.RedirectStandardError = $false
    }
    $p = New-Object System.Diagnostics.Process
    $p.StartInfo = $psi
    [void]$p.Start()
    return $p
}

function Ensure-MySQL {
    if (Test-TcpPort 3306) { return $true }
    $existing = Get-Process -Name "mysqld" -ErrorAction SilentlyContinue
    if (-not $existing) {
        Write-WatchLog "Starting MySQL 8.4.3 on port 3306..."
        Start-Process -FilePath $mysqldExe `
            -ArgumentList "--defaults-file=`"$mysqlIni`"" `
            -WorkingDirectory (Split-Path $mysqldExe -Parent) `
            -WindowStyle Hidden `
            -RedirectStandardError (Join-Path $logDir "mysql.err.log")
    }
    for ($i = 0; $i -lt 25; $i++) {
        if (Test-TcpPort 3306) {
            Write-WatchLog "MySQL 8.4.3 ready on 127.0.0.1:3306"
            return $true
        }
        Start-Sleep -Milliseconds 400
    }
    Write-WatchLog "WARN: MySQL did not bind port 3306 within 10s"
    return $false
}

function Ensure-Apache {
    if (Test-TcpPort 80) { return $true }
    if (Test-Path $httpdExe) {
        Write-WatchLog "Starting Laragon Apache on port 80 (phpMyAdmin)..."
        Start-Process -FilePath $httpdExe `
            -WorkingDirectory (Split-Path $httpdExe -Parent) `
            -WindowStyle Hidden
        Start-Sleep -Seconds 2
    }
    return (Test-TcpPort 80)
}

function Ensure-FastAPI {
    if (Test-TcpPort 8000) { return $true }
    if (-not (Test-TcpPort 3306)) { return $false }
    Write-WatchLog "Starting FastAPI backend on 0.0.0.0:8000..."
    Start-Process -FilePath $pythonExe `
        -ArgumentList "-m uvicorn app.main:app --host 0.0.0.0 --port 8000" `
        -WorkingDirectory $backendDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir "fastapi.out.log") `
        -RedirectStandardError (Join-Path $logDir "fastapi.err.log")
    for ($i = 0; $i -lt 20; $i++) {
        if (Test-TcpPort 8000) {
            Write-WatchLog "FastAPI ready on 0.0.0.0:8000"
            return $true
        }
        Start-Sleep -Milliseconds 400
    }
    return $false
}

function Ensure-NextJS {
    if (Test-TcpPort 3000) { return $true }
    if (Test-Path $nextBin) {
        Write-WatchLog "Starting Next.js web server on 0.0.0.0:3000..."
        Start-Process -FilePath $nodeExe `
            -ArgumentList "`"$nextBin`" start --hostname 0.0.0.0 --port 3000" `
            -WorkingDirectory $webDir `
            -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir "nextjs.out.log") `
            -RedirectStandardError (Join-Path $logDir "nextjs.err.log")
        for ($i = 0; $i -lt 20; $i++) {
            if (Test-TcpPort 3000) {
                Write-WatchLog "Next.js ready on 0.0.0.0:3000"
                return $true
            }
            Start-Sleep -Milliseconds 400
        }
    }
    return $false
}

function Ensure-Deden {
    if (Test-TcpPort 3100) { return $true }
    if (Test-Path $dedenNext) {
        Write-WatchLog "Starting Deden Pengelola Next.js server on 0.0.0.0:3100..."
        $env:SECOND_BACKEND_URL = "http://127.0.0.1:8000"
        Start-Process -FilePath $nodeExe `
            -ArgumentList "`"$dedenNext`" start --hostname 0.0.0.0 --port 3100" `
            -WorkingDirectory $dedenRoot `
            -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir "deden.out.log") `
            -RedirectStandardError (Join-Path $logDir "deden.err.log")
        for ($i = 0; $i -lt 20; $i++) {
            if (Test-TcpPort 3100) {
                Write-WatchLog "Deden Pengelola ready on 0.0.0.0:3100"
                return $true
            }
            Start-Sleep -Milliseconds 400
        }
    }
    return $false
}

Write-WatchLog "=== SECOND Stack Watchdog started (PID $PID) ==="

try {
    while ($true) {
        $mysqlOk = Ensure-MySQL
        [void](Ensure-Apache)
        if ($mysqlOk) {
            [void](Ensure-FastAPI)
        }
        [void](Ensure-NextJS)
        [void](Ensure-Deden)
        Start-Sleep -Seconds 5
    }
} finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
