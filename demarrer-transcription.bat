@echo off
cd /d "%~dp0"
echo ==========================================
echo   Moteur de transcription locale
echo ==========================================
where py >nul 2>nul
if errorlevel 1 (
  echo Python est introuvable. Installe Python 3.10+ et coche "Add Python to PATH".
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  echo Creation de l'environnement Python...
  py -3 -m venv .venv
  if errorlevel 1 (
    echo Impossible de creer l'environnement Python.
    pause
    exit /b 1
  )
)
echo Installation/verificiation des dependances...
".venv\Scripts\python.exe" -m pip install --upgrade pip
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
  echo Echec de l'installation des dependances.
  pause
  exit /b 1
)
echo.
echo Le moteur local demarre sur http://127.0.0.1:8765
echo Au premier lancement, le modele Whisper (environ 500 Mo) sera telecharge.
echo Laissez cette fenetre ouverte pendant les transcriptions.
".venv\Scripts\python.exe" server.py
pause
