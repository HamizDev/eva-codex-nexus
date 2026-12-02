function Get-EvaShortcutIconLocation {
  param(
    [Parameter(Mandatory)][string]$Executable,
    [switch]$VerifyOnly
  )

  $iconPath = Join-Path $env:LOCALAPPDATA 'EVACodexSkin\codex-shortcut.ico'
  if (Test-Path -LiteralPath $iconPath -PathType Leaf) { return "$iconPath,0" }

  $source = Join-Path (Split-Path -Parent $Executable) 'resources\icon-chatgpt.ico'
  if ($VerifyOnly -or -not (Test-Path -LiteralPath $source -PathType Leaf)) {
    return "$Executable,0"
  }

  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $iconPath) | Out-Null
  $temporary = "$iconPath.$([guid]::NewGuid().ToString('N')).tmp"
  try {
    [IO.File]::Copy($source, $temporary)
    try {
      [IO.File]::Move($temporary, $iconPath)
    } catch [IO.IOException] {
      if (-not (Test-Path -LiteralPath $iconPath -PathType Leaf)) { throw }
    }
  } finally {
    [IO.File]::Delete($temporary)
  }
  return "$iconPath,0"
}
