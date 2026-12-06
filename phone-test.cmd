@echo off
rem Chay SportSnap tren dien thoai qua Cloudflare tunnel (HTTPS)
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.venv\Scripts\python.exe" (
  echo [LOI] Chua thay moi truong Python backend\.venv.
  echo Hay chay trong thu muc backend:
  echo   python -m venv .venv ^&^& .venv\Scripts\python.exe -m pip install -r requirements.txt
  pause
  exit /b 1
)

rem 1. Khoi dong Backend (FastAPI port 8000) neu chua chay (dung /D de ho tro duong dan co dau cach)
netstat -ano | findstr /r /c:":8000 .*LISTENING" >nul || start "SportSnap Backend" /D "%ROOT%backend" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --port 8000"

rem 2. Khoi dong Frontend (Vite port 5173) neu chua chay
netstat -ano | findstr /r /c:":5173 .*LISTENING" >nul || start "SportSnap Frontend" /D "%ROOT%frontend" cmd /k "npm.cmd run dev"

echo Dang cho may chu AI (cong 8000) nap mo hinh...
powershell -NoProfile -Command "for ($i=0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $j = $r.Content | ConvertFrom-Json; if ($j.model_loaded) { exit 0 } else { Write-Host ('[CANH BAO] Backend da len nhung chua nap duoc mo hinh (reason=' + $j.reason + '). Hay xem cua so SportSnap Backend va chay lai pip install -r requirements.txt.'); exit 2 } } } catch {}; Start-Sleep -Seconds 1 }; Write-Host '[CANH BAO] Het thoi gian cho backend (cong 8000). Hay kiem tra cua so SportSnap Backend.'; exit 1"

echo =====================================================================
echo Dang tao duong dan HTTPS qua Cloudflare Tunnel...
echo Hay cho link co dang: https://xxxx.trycloudflare.com xuat hien ben duoi.
echo Mo link do tren trinh duyet dien thoai (Chrome / Safari) de mo app.
echo =====================================================================
cloudflared tunnel --url http://127.0.0.1:5173
