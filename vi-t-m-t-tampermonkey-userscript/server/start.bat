@echo off
cd /d "%~dp0"

set "PIKAFISH_EXE=D:\pikafish-web-to-local-main\pikafish-web-to-local-main\Pikafish.2026-01-02\Windows\pikafish-avx2.exe"

where node >nul 2>nul
if errorlevel 1 (
  echo Khong tim thay Node.js. Hay cai Node.js truoc.
  pause
  exit /b 1
)

if not exist "%PIKAFISH_EXE%" (
  echo Khong tim thay engine:
  echo %PIKAFISH_EXE%
  echo.
  echo Hay copy pikafish-avx2.exe vao thu muc server hoac sua bien PIKAFISH_EXE trong file start.bat.
  pause
  exit /b 1
)

if not exist "%~dp0..\noop" (
  rem noop de giu batch ASCII va tranh loi parser voi dau ngoac trong block sau.
)

for %%I in ("%PIKAFISH_EXE%") do set "PIKAFISH_DIR=%%~dpI"
if not exist "%PIKAFISH_DIR%pikafish.nnue" (
  if exist "%PIKAFISH_DIR%..\pikafish.nnue" (
    echo Copy pikafish.nnue tu thu muc goi Pikafish...
    copy /Y "%PIKAFISH_DIR%..\pikafish.nnue" "%PIKAFISH_DIR%pikafish.nnue" >nul
  ) else (
    echo Thieu pikafish.nnue, dang tai file mang danh gia...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri 'https://github.com/official-pikafish/Networks/releases/download/master-net/pikafish.nnue' -OutFile '%PIKAFISH_DIR%pikafish.nnue'"
  )
  if errorlevel 1 (
    echo Chuan bi pikafish.nnue that bai.
    pause
    exit /b 1
  )
)

if not exist "node_modules\ws" (
  echo Dang cai goi ws...
  npm install
  if errorlevel 1 (
    echo Cai npm package that bai.
    pause
    exit /b 1
  )
)

node server.js
pause
