@echo off
cd /d "%~dp0"
python -m pip install -q -r requirements.txt || goto fail
if not exist .secret python -c "import secrets;open('.secret','w').write(secrets.token_hex(32))"
set /p SECRET_KEY=<.secret
set DEV=1
python build.py || goto fail
python -c "import sys;from app import *;app.app_context().push();sys.exit(0 if User.query.filter_by(role='admin').first() else 1)"
if not errorlevel 1 goto run
echo.
echo Create your admin login. The password stays hidden while you type.
python -m flask --app app create-admin || goto fail
:run
start "" /b cmd /c "timeout /t 3 >nul & start http://127.0.0.1:5000"
echo App running at http://127.0.0.1:5000 - keep this window open.
python -m flask --app app run
:fail
pause
