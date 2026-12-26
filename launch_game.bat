@echo off
title C.L.A.U.D.E. vs. The Mutant Sinister 6 — Launcher
echo Launching C.L.A.U.D.E. 3D FPS...
cd /d "%~dp0"
start "" "http://localhost:8765/index.html"
python -m http.server 8765
