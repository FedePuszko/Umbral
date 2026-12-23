; Instalador por usuario (no pide permisos de administrador).
Unicode true
!include "MUI2.nsh"
Name "Umbral"
OutFile "dist\Umbral-Setup-0.2.1.exe"
InstallDir "$LOCALAPPDATA\Programs\Umbral"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_FINISHPAGE_RUN "$INSTDIR\Umbral.exe"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Umbral"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

Section
  ; Cierra una versión anterior en ejecución.
  nsExec::Exec 'taskkill /F /IM Umbral.exe'
  Sleep 800
  SetOutPath "$INSTDIR"
  File /r "dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  CreateShortcut "$SMPROGRAMS\Umbral.lnk" "$INSTDIR\Umbral.exe"
  CreateShortcut "$DESKTOP\Umbral.lnk" "$INSTDIR\Umbral.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Umbral"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "0.2.1"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\Umbral.exe"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM Umbral.exe'
  Sleep 800
  Delete "$SMPROGRAMS\Umbral.lnk"
  Delete "$DESKTOP\Umbral.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.fedepuszko.umbral"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
