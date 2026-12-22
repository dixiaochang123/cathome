@echo off
chcp 65001 >nul
cd /d E:\project\cathome
echo ============================================
echo   WeChat build patcher (idempotent)
echo   Patches ALL wechatgame* builds automatically
echo ============================================
echo.
node tools/patch_wechat_build.mjs
echo.
echo Done. You can now open the build in WeChat DevTools.
pause
