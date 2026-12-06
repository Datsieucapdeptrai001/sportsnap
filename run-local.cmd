@echo off
rem Chay SportSnap tren may tinh cuc bo (localhost)
set "ROOT=%~dp0"

echo Dang khoi dong SportSnap tren may tinh...

rem 1. Khoi dong Backend neu chua chay
netstat -ano | findstr /r /c:":8000 .*LISTENING" >nul || start "SportSnap Backend" cmd /k "cd /d %ROOT%backend && .venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000"

rem 2. Khoi dong Frontend neu chua chay
netstat -ano | findstr /r /c:":5173 .*LISTENING" >nul || start "SportSnap Frontend" cmd /k "cd /d %ROOT%frontend && npm.cmd run dev"

echo Dang cho may chu AI (cong 8000) nap mo hinh...
powershell -NoProfile -Command "for ($i=0; $i -lt 45; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Seconds 1 }; exit 1"

echo Dang mo trinh duyet...
start http://localhost:5173
