@echo off
chcp 65001 >nul
cd /d "%~dp0"

if exist "node_modules" goto check_dist
echo Installing dependencies...
call npm install
if errorlevel 1 goto err_install

:check_dist
if exist "dist\index.html" goto run_server
echo Building application...
call npm run build
if errorlevel 1 goto err_build

:run_server
node serve.mjs %*
if errorlevel 1 pause
exit /b %errorlevel%

:err_install
echo Failed to install dependencies.
pause
exit /b 1

:err_build
echo Failed to build application.
pause
exit /b 1
