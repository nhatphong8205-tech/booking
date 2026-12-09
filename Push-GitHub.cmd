@echo off
chcp 65001 >nul
title Push code len GitHub (nhatphong8205-tech/booking)
cd /d "%~dp0"
echo ======================================================================
echo   CAP NHAT & PUSH CODE LEN GITHUB -> VERCEL TU DONG DEPLOY
echo   Repo: https://github.com/nhatphong8205-tech/booking.git
echo ======================================================================
"C:\Program Files\Git\cmd\git.exe" add .
"C:\Program Files\Git\cmd\git.exe" commit -m "feat: merge Booking app into unified Google Sheet 1nHriq_...EcdI with auto-migration"
"C:\Program Files\Git\cmd\git.exe" push -u origin main
echo.
echo [XONG] Doi khoang 15 giay de Vercel tu dong cap nhat website!
pause
