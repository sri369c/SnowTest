@echo off
rem SnowTest - portable. Every setting comes from SnowTest.conf beside this file.
rem Closing this window (or Ctrl+C) stops the server.
setlocal
set "SNOWTEST_CONFIG=%~dp0SnowTest.conf"
"%~dp0runtime\snowtest.exe" "%~dp0dist\cli.js" %*
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" (
  echo.
  echo SnowTest stopped with code %CODE%.
  pause
)
endlocal
