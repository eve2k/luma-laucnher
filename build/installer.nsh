; This is a per-user installer. Run the executable directly and asynchronously
; instead of asking Explorer to resolve the shortcut on the wizard's UI thread.
!macro customFinishPage
  Function LaunchLuma
    HideWindow
    SetOutPath "$INSTDIR"
    ClearErrors
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    IfErrors 0 +2
    MessageBox MB_OK|MB_ICONEXCLAMATION "Luma was installed but could not start. Open Luma from the Start menu."
  FunctionEnd
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION LaunchLuma
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnWelcomePage
  Var DeleteProfileCheckbox
  Var DeleteProfile
  UninstPage custom un.ProfilePage un.ProfileLeave

  Function un.ProfilePage
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
    ${If} $0 == 1066
      !insertmacro MUI_HEADER_TEXT "Gỡ cài đặt Luma" "Chọn dữ liệu muốn giữ lại trên máy."
      ${NSD_CreateLabel} 0 0 100% 30u "Theo mặc định, Luma sẽ giữ thư viện và cài đặt của bạn để dùng lại khi cài lại."
      Pop $1
      ${NSD_CreateCheckbox} 0 36u 100% 16u "Xóa cả dữ liệu Luma của tôi"
      Pop $DeleteProfileCheckbox
      ${NSD_CreateLabel} 10u 58u 94% 60u "Xóa vĩnh viễn cài đặt, danh sách game, thời gian chơi và ảnh lưu trong Luma. Game đã cài và các tệp gốc không bị xóa."
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Uninstall Luma" "Choose what to keep on this PC."
      ${NSD_CreateLabel} 0 0 100% 30u "By default, Luma keeps your library and preferences for the next time you install it."
      Pop $1
      ${NSD_CreateCheckbox} 0 36u 100% 16u "Also delete my Luma data"
      Pop $DeleteProfileCheckbox
      ${NSD_CreateLabel} 10u 58u 94% 60u "Permanently delete settings, library entries, playtime and artwork stored in Luma. Installed games and original files are not deleted."
    ${EndIf}
    Pop $1
    ${NSD_Uncheck} $DeleteProfileCheckbox
    nsDialogs::Show
  FunctionEnd

  Function un.ProfileLeave
    ${NSD_GetState} $DeleteProfileCheckbox $DeleteProfile
  FunctionEnd
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
  ${AndIfNot} ${Silent}
  ${AndIf} $DeleteProfile == ${BST_CHECKED}
    SetShellVarContext current
    ; Only remove Luma-owned data. Never follow paths recorded in games.json.
    Delete "$APPDATA\${PRODUCT_FILENAME}\settings.json"
    Delete "$APPDATA\${PRODUCT_FILENAME}\games.json"
    Delete "$APPDATA\${PRODUCT_FILENAME}\games.json.tmp"
    Delete "$APPDATA\${PRODUCT_FILENAME}\discord-win32-v1.json"
    Delete "$APPDATA\${PRODUCT_FILENAME}\discord-win32-v1.json.tmp"
    RMDir /r "$APPDATA\${PRODUCT_FILENAME}\art"
    RMDir /r "$APPDATA\${PRODUCT_FILENAME}\updates"
    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  ${EndIf}
!macroend
