@echo off
chcp 65001 >nul
title Мова
cd /d "%~dp0"
if exist ".tools\node\node.exe" set "PATH=%~dp0.tools\node;%PATH%"
rem Если «Мова» уже запущена, просто открываем её в браузере.
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:5173/ | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  start "" http://localhost:5173/
  exit /b
)
where node >nul 2>nul
if errorlevel 1 goto nonode
if not exist "node_modules\vite" goto install
:run
echo.
echo   Запускаю «Мову». Браузер откроется сам через несколько секунд.
echo   Не закрывайте это окно, пока учитесь: в нём работает приложение.
echo   Всё происходит только на вашем компьютере, в интернет ничего не отправляется.
echo   Закончили — просто закройте это окно.
echo.
call npm run dev -- --open
pause
exit /b
:install
echo.
echo   Первый запуск: скачиваю нужные части приложения. Это займёт пару минут, нужен интернет.
echo.
call npm ci
if errorlevel 1 goto failed
goto run
:nonode
echo.
echo   Для запуска нужна бесплатная программа Node.js версии 22 или новее.
echo   Скачайте её с сайта https://nodejs.org, установите и откройте этот файл ещё раз.
echo.
pause
exit /b 1
:failed
echo.
echo   Не получилось скачать нужные части. Проверьте интернет и откройте этот файл ещё раз.
echo.
pause
exit /b 1
