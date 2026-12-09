@echo off
chcp 65001 >nul
title Push code len GitHub (nhatphong8205-tech/booking)
cd /d "%~dp0"
echo ======================================================================
echo   CAP NHAT & PUSH CODE LEN GITHUB -> VERCEL TU DONG DEPLOY
echo   Repo: https://github.com/nhatphong8205-tech/booking.git
echo ======================================================================
"C:\Program Files\Git\cmd\git.exe" add .
"C:\Program Files\Git\cmd\git.exe" commit -m "feat: remove GHN concung and GHN sheets, hide Giap Anh Duong customer from providers"
"C:\Program Files\Git\cmd\git.exe" push -u origin main
echo.
echo [XONG] Doi khoang 15 giay de Vercel tu dong cap nhat website!
pause
