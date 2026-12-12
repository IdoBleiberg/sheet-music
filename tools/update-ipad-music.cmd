@echo off
rem Double-click (or use the desktop shortcut): converts new PDFs from Downloads\MuseScore
rem and puts every song on the website, where the iPad app picks them up by itself.
title Update iPad music
cd /d "%~dp0.."
node tools\sync.mjs
echo.
pause
