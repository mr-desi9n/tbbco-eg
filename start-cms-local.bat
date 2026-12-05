@echo off
cd /d "%~dp0"
echo Starting TABBCO Website & Local CMS Admin Server...
start "" http://127.0.0.1:4173/admin/
node server.mjs
