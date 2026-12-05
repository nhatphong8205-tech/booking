@echo off
chcp 65001 >nul
title NAK Logistics - May chu Web Booking (http://localhost:8080)
echo ======================================================================
echo   DANG KHOI DONG MAY CHU WEB BOOKING VAN TAI TAI http://localhost:8080
echo   (Giu cua so nay mo khi su dung.Trinh duyet se tu dong mo...)
echo ======================================================================
start "" "http://localhost:8080"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8080
pause
