import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function read(relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

test("PowerShell 启动器保留 Windows PowerShell 5.1 所需的 UTF-8 BOM", () => {
  for (const relative of [
    "codex-skin/Start-EVA.ps1",
    "codex-skin/Import-EVA-Theme.ps1",
    "codex-skin/Restore-EVA.ps1",
    "scripts/Install-EVA-DesktopShortcut.ps1",
  ]) {
    const bytes = fs.readFileSync(path.join(root, relative));
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], relative);
  }
});

test("启动器只通过已验证的官方 Appx 与回环 CDP 工作", () => {
  const source = read("codex-skin/Start-EVA.ps1");
  for (const fragment of [
    "Get-AppxPackage -Name 'OpenAI.Codex'",
    "Get-AuthenticodeSignature",
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=",
    "--user-data-dir=",
    "Test-CdpEndpoint",
    "Test-ProcessDescendsFrom",
    "Get-CodexLaunchId",
    "CreationDate",
    "--boot-id",
    "--force-token",
    "[guid]::NewGuid().ToString('N')",
    "-ForceToken",
    "$runtime.driver",
    "$state.driver = $selectedDriver",
    "Stop-Codex",
    "Stop-StaleInjectors",
    "Get-ProcessRows",
    "--watch",
  ]) {
    assert.ok(source.includes(fragment), `missing launcher contract: ${fragment}`);
  }
  assert.ok(!source.includes("app.asar"));
  assert.ok(!source.includes("WindowsApps\\OpenAI.Codex_") || source.includes("Capture"));
  assert.ok(source.includes("[switch]$GuiPrompt"));
  assert.ok(source.includes("System.Windows.Forms.MessageBox"));
  assert.ok(source.includes("Confirm-CodexRestart"));
});

test("CDP 目标列表兼容 Windows PowerShell 5.1 的数组返回", () => {
  const source = read("codex-skin/Start-EVA.ps1");
  assert.match(
    source,
    /Invoke-RestMethod -Uri "http:\/\/127\.0\.0\.1:\$CdpPort\/json\/list" -TimeoutSec 2 -MaximumRedirection 0 \| ForEach-Object \{ \$_ \}/,
  );
});

test("启动器只复用当前 Codex 安装上仍可用的备用端口", {
  skip: process.platform !== "win32",
}, () => {
  const script = String.raw`
    $ErrorActionPreference = 'Stop'
    $launcher = Join-Path (Get-Location) 'codex-skin\Start-EVA.ps1'
    $syntax = [System.Management.Automation.Language.Parser]::ParseFile($launcher, [ref]$null, [ref]$null)
    $definition = $syntax.Find({
      param($node)
      $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
        $node.Name -eq 'Find-ActiveCodexCdpPort'
    }, $true)
    . ([scriptblock]::Create($definition.Extent.Text))

    function Test-CdpEndpoint {
      param([int]$CdpPort, [string]$Executable)
      return $CdpPort -in $availablePorts
    }

    $executable = 'C:\Current\ChatGPT.exe'
    $saved = @{ app = 'EVA-CODEX-SKIN'; codexExe = $executable; port = 9346 }
    $availablePorts = @(9346)
    $reused = Find-ActiveCodexCdpPort -CdpPort 9345 -Executable $executable -SavedState $saved
    $explicit = Find-ActiveCodexCdpPort -CdpPort 9345 -Executable $executable
    $availablePorts = @(9345)
    $closed = Find-ActiveCodexCdpPort -CdpPort 9345 -Executable $executable -SavedState $saved
    $availablePorts = @(9345, 9346)
    $saved.codexExe = 'C:\Previous\ChatGPT.exe'
    $previous = Find-ActiveCodexCdpPort -CdpPort 9345 -Executable $executable -SavedState $saved

    [ordered]@{ reused = $reused; explicit = $explicit; closed = $closed; previous = $previous } |
      ConvertTo-Json -Compress
  `;
  const result = spawnSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64"),
  ], { cwd: root, encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    reused: 9346,
    explicit: null,
    closed: 9345,
    previous: 9345,
  });
});

test("注入器与 CDP 等待并行启动，避免聊天页先出现", () => {
  const source = read("codex-skin/Start-EVA.ps1");
  const processWaitIndex = source.indexOf("$launchedProcess = Wait-CodexProcess");
  const injectorIndex = source.indexOf("$injector = Start-Injector");
  const waitIndex = source.indexOf(
    "if (-not (Wait-CdpEndpoint",
    injectorIndex,
  );
  assert.ok(processWaitIndex > 0);
  assert.ok(injectorIndex > 0);
  assert.ok(processWaitIndex < injectorIndex);
  assert.ok(waitIndex > injectorIndex);
  assert.match(source, /\$bootId = Get-CodexLaunchId -Install \$install/);
});

test("默认入口只启动官方 Codex 皮肤", () => {
  const skin = read("Start-EVA.cmd");
  const vbs = read("Start-EVA.vbs");
  assert.match(skin, /Start-EVA\.vbs/);
  assert.match(vbs, /codex-skin\\Start-EVA\.ps1/);
  assert.match(vbs, /-PromptRestart/);
  assert.match(vbs, /-GuiPrompt/);
  assert.match(vbs, /shell\.Run command, 0, False/);
  assert.equal(fs.existsSync(path.join(root, "Start-EVA-Workbench.cmd")), false);
  assert.equal(fs.existsSync(path.join(root, "workbench", "start.ps1")), false);
  assert.match(read("Restore-EVA.cmd"), /Restore-EVA\.ps1/);
});

test("Store 客户端从包内启动，备用激活保留包身份", {
  skip: process.platform !== "win32",
}, (context) => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "eva-launch-test-"));
  context.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));

  const script = String.raw`
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $launcher = Join-Path (Get-Location) 'codex-skin\Start-EVA.ps1'
    $syntax = [System.Management.Automation.Language.Parser]::ParseFile($launcher, [ref]$null, [ref]$null)
    $start = $syntax.Find({
      param($node)
      $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
        $node.Name -eq 'Start-CodexWithCdp'
    }, $true)
    . ([scriptblock]::Create($start.Extent.Text))

    Add-Type -TypeDefinition @'
namespace EVACodexSkin {
  public static class ApplicationActivationManager {
    public static string ApplicationId;
    public static string Arguments;
    public static uint Activate(string id, string arguments) {
      ApplicationId = id;
      Arguments = arguments;
      return 1;
    }
  }
}
'@
    function Write-Step {}
    function Write-Warning {}
    function Test-CdpEndpoint { return $false }
    function Get-CodexProcesses { return @{ CommandLine = 'ChatGPT.exe --type=renderer' } }
    function Stop-Codex { throw 'Store activation must not forcibly close Codex.' }
    function Invoke-CommandInDesktopPackage {
      [CmdletBinding()]
      param($PackageFamilyName, $AppId, $Command, [Alias('Args')]$LaunchArguments)
      $script:packageLaunch = @{ family = $PackageFamilyName; id = $AppId; exe = $Command; arguments = $LaunchArguments }
      if ($script:rejectPackagedLaunch) { throw 'Simulated package launch error' }
    }
    function Start-Process {
      param($FilePath, $ArgumentList, $WorkingDirectory, $WindowStyle)
      $script:directLaunch = $FilePath
    }

    $exe = 'C:\Codex\ChatGPT.exe'
    $family = 'OpenAI.Codex_test'
    $aumid = "$family!App"
    $install = @{ Executable = $exe; PackageFamilyName = $family; AppUserModelId = $aumid }
    $profile = Join-Path $env:EVA_LAUNCH_TEST_ROOT 'profile with spaces'
    Start-CodexWithCdp -Install $install -CdpPort 9346 -UserDataDir $profile
    $primary = $script:packageLaunch
    $activatedOnSuccess = [EVACodexSkin.ApplicationActivationManager]::ApplicationId
    $script:rejectPackagedLaunch = $true
    Start-CodexWithCdp -Install $install -CdpPort 9346 -UserDataDir $profile
    $directStoreLaunch = $script:directLaunch
    Start-CodexWithCdp -Install @{ Executable = $exe } -CdpPort 9346 -UserDataDir $profile
    [ordered]@{
      primary = $primary
      activatedOnSuccess = $activatedOnSuccess
      activatedOnFailure = [EVACodexSkin.ApplicationActivationManager]::ApplicationId
      activationArguments = [EVACodexSkin.ApplicationActivationManager]::Arguments
      directStoreLaunch = $directStoreLaunch
      standaloneLaunch = $script:directLaunch
    } | ConvertTo-Json -Compress
  `;
  const result = spawnSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64"),
  ], {
    cwd: root, env: { ...process.env, EVA_LAUNCH_TEST_ROOT: temporaryRoot },
    encoding: "utf8", windowsHide: true, timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const actual = JSON.parse(result.stdout);
  assert.deepEqual(actual.primary, {
    family: "OpenAI.Codex_test",
    id: "App",
    exe: "C:\\Codex\\ChatGPT.exe",
    arguments: "--remote-debugging-address=127.0.0.1 --remote-debugging-port=9346"
      + ' --autoplay-policy=no-user-gesture-required --user-data-dir="'
      + path.join(temporaryRoot, "profile with spaces") + '"',
  });
  assert.equal(actual.activatedOnSuccess, null);
  assert.equal(actual.activatedOnFailure, "OpenAI.Codex_test!App");
  assert.equal(actual.activationArguments, actual.primary.arguments);
  assert.equal(actual.directStoreLaunch, null);
  assert.equal(actual.standaloneLaunch, "C:\\Codex\\ChatGPT.exe");
});

test("桌面快捷方式使用官方 Codex 图标并指向隐藏启动器", () => {
  const source = read("scripts/Install-EVA-DesktopShortcut.ps1");
  for (const fragment of [
    "Get-AppxPackage -Name 'OpenAI.Codex'",
    "Import-EVA-Theme.ps1",
    "ThemeDestination",
    "Desktop",
    "TargetPath = $wscript",
    "Get-EvaShortcutIconLocation -Executable $codex.Path -VerifyOnly:$VerifyOnly",
    "IconLocation = $iconLocation",
    "Start-EVA.vbs",
    "WindowStyle = 7",
  ]) {
    assert.ok(source.includes(fragment), `missing shortcut contract: ${fragment}`);
  }
});

test("启动器会在 Codex 更新后自动刷新桌面快捷方式图标", () => {
  const source = read("codex-skin/Start-EVA.ps1");
  for (const fragment of [
    "function Repair-EvaDesktopShortcutIcon",
    "Repair-EvaDesktopShortcutIcon -Executable $install.Executable",
    "Get-EvaShortcutIconLocation -Executable $Executable",
    "$shortcut.IconLocation = $iconLocation",
    "桌面快捷方式图标已刷新。",
  ]) {
    assert.ok(source.includes(fragment), `missing shortcut repair contract: ${fragment}`);
  }
});

test("桌面图标缓存不依赖旧的 Codex 安装路径", {
  skip: process.platform !== "win32",
}, (context) => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "eva-shortcut-icon-"));
  const oldApp = path.join(temporaryRoot, "old", "app");
  const resources = path.join(oldApp, "resources");
  const sourceIcon = path.join(resources, "icon-chatgpt.ico");
  fs.mkdirSync(resources, { recursive: true });
  fs.writeFileSync(sourceIcon, "original icon fixture");
  context.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));

  const script = String.raw`
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    . (Join-Path (Get-Location) 'codex-skin\Shortcut-Icon.ps1')
    $oldExe = Join-Path $env:LOCALAPPDATA 'old\app\ChatGPT.exe'
    $newExe = Join-Path $env:LOCALAPPDATA 'new\app\ChatGPT.exe'
    $cache = Join-Path $env:LOCALAPPDATA 'EVACodexSkin\codex-shortcut.ico'
    $readOnly = Get-EvaShortcutIconLocation -Executable $oldExe -VerifyOnly
    $createdDuringVerify = Test-Path -LiteralPath $cache -PathType Leaf
    $initial = Get-EvaShortcutIconLocation -Executable $oldExe
    $updated = Get-EvaShortcutIconLocation -Executable $newExe
    [ordered]@{ readOnly = $readOnly; createdDuringVerify = $createdDuringVerify; initial = $initial; updated = $updated } |
      ConvertTo-Json -Compress
  `;
  const result = spawnSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64"),
  ], {
    cwd: root, env: { ...process.env, LOCALAPPDATA: temporaryRoot },
    encoding: "utf8", windowsHide: true, timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const icon = path.join(temporaryRoot, "EVACodexSkin", "codex-shortcut.ico");
  assert.deepEqual(JSON.parse(result.stdout), {
    readOnly: path.join(oldApp, "ChatGPT.exe") + ",0",
    createdDuringVerify: false,
    initial: icon + ",0",
    updated: icon + ",0",
  });
  assert.deepEqual(fs.readFileSync(icon), fs.readFileSync(sourceIcon));
});

test("默认启动和桌面安装都会准备内置 EVA 素材包", () => {
  const launcher = read("codex-skin/Start-EVA.ps1");
  for (const fragment of [
    "BundledThemeRoot",
    "Ensure-BundledTheme",
    "Import-EVA-Theme.ps1",
    "$assetCount = @($imported.assets).Count",
    "assetCount -lt 20",
  ]) {
    assert.ok(launcher.includes(fragment), `missing automatic theme import contract: ${fragment}`);
  }
  assert.ok(launcher.indexOf("Ensure-BundledTheme") < launcher.indexOf("$saved = Read-SavedState"));
});

test("EVA 主题素材导入器只在本地复制并校验媒体", () => {
  const source = read("codex-skin/Import-EVA-Theme.ps1");
  for (const fragment of [
    "EVA_THEME_SOURCE_ROOT",
    "eva-theme",
    "assets\\manifest.json",
    "MEDIA-LICENSE.md",
    "asukaPortrait",
    "reiPortrait",
    "asukaPickVoice",
    "reiPickVoice",
    "asukaWelcome",
    "reiWelcome",
    "asukaApproval",
    "reiApproval",
    "asukaComplete",
    "reiComplete",
    "typing",
    "Get-FileHash",
    "sourceCommit",
    "sourceVersion",
    "missingIds",
    "existingFilesPresent",
    "PACK-NOTICE.txt",
    "no redistribution without written permission",
  ]) {
    assert.ok(source.includes(fragment), `missing EVA theme importer contract: ${fragment}`);
  }
});

test("仓库内置 EVA 素材包保留独立媒体许可和校验清单", () => {
  const pack = JSON.parse(read("eva-theme/assets/manifest.json"));
  assert.equal(pack.package, "eva-theme-pack");
  assert.equal(pack.sourceVersion, "0.51.2");
  assert.equal(Object.keys(pack.assets).length, 20);
  assert.match(read("eva-theme/MEDIA-LICENSE.md"), /All rights reserved/i);
  assert.match(read("eva-theme/MEDIA-LICENSE.md"), /prior written permission/i);
  assert.match(read("eva-theme/NOTICE.md"), /MEDIA-LICENSE\.md/);
});

test("恢复脚本同时处理 CDP 清理和注入器进程", () => {
  const source = read("codex-skin/Restore-EVA.ps1");
  assert.ok(source.includes("Stop-Process -Id"));
  assert.ok(source.includes("--remove"));
  assert.ok(source.indexOf("--remove") >= 0);
  assert.ok(source.indexOf("Stop-Process -Id") >= 0);
});

test("package 版本与皮肤版本一致", () => {
  const pkg = JSON.parse(read("package.json"));
  const injector = read("codex-skin/injector.mjs");
  const launcher = read("codex-skin/Start-EVA.ps1");
  assert.equal(injector.match(/^export const SKIN_VERSION = "([^"]+)";$/m)?.[1], pkg.version);
  assert.equal(launcher.match(/^\$SkinVersion = '([^']+)'$/m)?.[1], pkg.version);
});

test("项目版权以 HamizDev 为主且不保留旧上游声明", () => {
  const license = read("LICENSE");
  assert.match(license, /Copyright \(c\) 2026 HamizDev/);
  assert.ok(!license.includes("Iris-change"));
  const notices = read("THIRD_PARTY_NOTICES.md");
  assert.match(notices, /EVA\/NERV visual identity/);
  assert.ok(!notices.includes("Dragon Codex Boot"));
  const licenseDir = path.join(root, "licenses");
  assert.deepEqual(fs.existsSync(licenseDir) ? fs.readdirSync(licenseDir).sort() : [], []);
});

test("来源说明只描述当前官方 Codex 换肤层", () => {
  const provenance = read("PROVENANCE.md");
  assert.match(provenance, /官方 Codex 桌面客户端换肤层/);
  assert.ok(!/HACKCLAW|骇爪|Dragon Codex Boot|Iris-change|codex app-server/i.test(provenance));
});
