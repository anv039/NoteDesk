@echo off
cd /d "%~dp0"
if exist ".local" echo stop>".local\stop"
