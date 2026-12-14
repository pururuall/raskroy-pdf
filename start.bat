@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto err_node

if exist "dist\index.html" goto run_server

if exist "node_modules" goto build_app
echo Installing dependencies...
call npm install
if errorlevel 1 goto err_install

:build_app
echo Building application...
call npm run build
if errorlevel 1 goto err_build

:run_server
node serve.mjs %*
if errorlevel 1 pause
exit /b %errorlevel%

:err_node
echo Node.js is not found. Please install Node.js LTS from https://nodejs.org/
pause
exit /b 1

:err_install
echo Failed to install dependencies.
pause
exit /b 1

:err_build
echo Failed to build application.
pause
exit /b 1
