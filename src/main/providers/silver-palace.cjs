const path = require('node:path')
const fs = require('node:fs')
const {read} = require('../services/files.cjs')
const exec = require('node:util').promisify(require('node:child_process').execFile)

// Only invoke the ready state of this launcher's shared Start/Update button.
async function silverStart(target,signal,probe=false) {
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $until = [DateTime]::UtcNow.AddSeconds(20)
    $condition = [Windows.Automation.PropertyCondition]::new(
      [Windows.Automation.AutomationElement]::ClassNameProperty,'GameStatusButton')
    $scope = [Windows.Automation.TreeScope]::Descendants
    do {
      $apps = @(Get-Process SilverPalaceLauncherGlobal -ErrorAction SilentlyContinue | Where-Object {
        $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.Path -and
        [IO.Path]::GetDirectoryName([IO.Path]::GetDirectoryName($_.Path)) -eq $env:LUMA_SILVER_DIR
      })
      if ($apps.Count -eq 1) {
        $root = [Windows.Automation.AutomationElement]::FromHandle($apps[0].MainWindowHandle)
        $buttons = $root.FindAll($scope,$condition)
        if ($buttons.Count -eq 1) {
          $btn = $buttons[0]
          if (!$btn.Current.AutomationId.EndsWith('.m_statusBtn')) { return }
          $labels = $btn.FindAll($scope,[Windows.Automation.Condition]::TrueCondition)
          foreach ($label in $labels) {
            if (!$label.Current.AutomationId.EndsWith('.m_toPauseContentMainTextLabel')) { continue }
            $invoke = $btn.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern)
            if ($btn.Current.IsEnabled -and !$btn.Current.IsOffscreen -and !$label.Current.IsOffscreen -and
                $label.Current.Name -eq 'Start Game') {
              if ($env:LUMA_SILVER_MODE -eq 'start') { $invoke.Invoke() }
              'ready'
              return
            }
          }
        }
      }
      Start-Sleep -Milliseconds 500
    } while ([DateTime]::UtcNow -lt $until)
  `
  const {stdout} = await exec(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',script],{
      windowsHide:true,timeout:24000,signal,
      env:{...process.env,LUMA_SILVER_DIR:path.dirname(target),LUMA_SILVER_MODE:probe?'probe':'start'}
    })
  return stdout.trim()==='ready'
}

async function silverFolders() {
  const binding = await read(path.join(process.env.APPDATA,'SilverPalaceLauncherGlobal','game_install_binding.conf.dat'))
  // The launcher appends a checksum after the JSON line.
  try {
    const rows = JSON.parse(binding.split(/\r?\n/,1)[0])
    return rows.map(row=>row.SilverPalacerPath || row.SilverPalacePath)
      .filter(dir=>typeof dir==='string' && /^[a-z]:[\\/]/i.test(dir))
  } catch { return [] }
}

async function silverArt() {
  const root = path.join(process.env.APPDATA,'SilverPalaceLauncherGlobal','template','localization')
  for (const locale of ['en_US','zh_CN']) {
    const folder = path.join(root,locale,'assets')
    const files = await fs.promises.readdir(folder,{withFileTypes:true}).catch(()=>[])
    const image = files.find(f=>f.isFile() && /(?:2560x1440|1920x1080).*\.(?:jpe?g|webp|png)$/i.test(f.name))
    if (!image) continue
    return path.join(folder,image.name)
  }
}

module.exports = {silverStart,silverFolders,silverArt}
