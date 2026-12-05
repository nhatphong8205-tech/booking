@echo off
chcp 65001 >nul
title Push code len GitHub (nhatphong8205-tech/booking)
cd /d "%~dp0"
echo ======================================================================
echo   PUSH CODE LEN GITHUB: https://github.com/nhatphong8205-tech/booking.git
echo   (Neu cua so Sign in to GitHub hien ra, hay bam Sign in with browser)
echo ======================================================================
"C:\Program Files\Git\cmd\git.exe" push -u origin main
echo.
pause
