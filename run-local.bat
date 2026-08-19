@echo off
title Lich Truc Dem - Local HRM
cd /d "%~dp0"
echo Dang khoi dong web va proxy HRM...
start "" "http://127.0.0.1:5501/truc-dem.html"
node dev-server.mjs
pause
