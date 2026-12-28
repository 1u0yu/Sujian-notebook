@echo off
chcp 65001 >nul
setlocal
rem 素笺开发模式启动脚本：自动把 Rust 工具链加入 PATH，再运行 npm run tauri dev
rem 用法：在项目目录执行 dev.cmd（可附加参数，例如 dev.cmd -- --help）
cd /d "%~dp0"

if exist "%USERPROFILE%\.cargo\bin\cargo.exe" set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"

where cargo >nul 2>nul
if errorlevel 1 (
  echo [素笺] 未找到 cargo：请先安装 Rust 工具链（默认位于 %USERPROFILE%\.cargo\bin）。
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [素笺] 未找到 npm：请先安装 Node.js 并确保已加入 PATH。
  exit /b 1
)

if not exist "node_modules\" (
  echo [素笺] 未检测到 node_modules，正在安装前端依赖…
  call npm install
  if errorlevel 1 (
    echo [素笺] 安装依赖失败，请检查网络或 npm 配置。
    exit /b 1
  )
)

echo [素笺] 正在启动开发版（前端热更新 + Rust 调试编译）…
call npm run tauri dev %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo [素笺] 启动失败（退出码 %EXIT_CODE%），请查看上方错误信息。
)
exit /b %EXIT_CODE%
