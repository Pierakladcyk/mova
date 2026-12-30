@echo off
chcp 65001 >nul
title Мова
cd /d "%~dp0"
if exist ".tools\node\node.exe" set "PATH=%~dp0.tools\node;%PATH%"
rem Калі «Мова» ўжо запушчаная, проста адкрываем яе ў браўзэры.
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
echo   Запускаю «Мову». Браўзэр адкрыецца сам праз некалькі сэкундаў.
echo   Не закрывайце гэтае акно, пакуль вучыцеся: у ім працуе дадатак.
echo   Усё адбываецца толькі на вашым кампутары, у інтэрнэт нічога не адпраўляецца.
echo   Скончылі — проста закрыйце гэтае акно.
echo.
call npm run dev -- --open
pause
exit /b
:install
echo.
echo   Першы запуск: загружаю патрэбныя часткі дадатку. Гэта зойме пару хвілінаў, патрэбны інтэрнэт.
echo.
call npm ci
if errorlevel 1 goto failed
goto run
:nonode
echo.
echo   Для запуску патрэбная бясплатная праграма Node.js вэрсіі 22 або навейшай.
echo   Загрузіце яе з сайту https://nodejs.org, усталюйце і адкрыйце гэты файл яшчэ раз.
echo.
pause
exit /b 1
:failed
echo.
echo   Не атрымалася загрузіць патрэбныя часткі. Праверце інтэрнэт і адкрыйце гэты файл яшчэ раз.
echo.
pause
exit /b 1
