using namespace System.Windows.Automation
param([int]$AppId, [int]$Reopen)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') { throw 'CI only' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$step = 'main window'
$window = $null
function Find-Controls([string]$Type) {
    $condition = [PropertyCondition]::new([AutomationElement]::ControlTypeProperty, [ControlType]::$Type)
    $window.FindAll([TreeScope]::Descendants, $condition)
}
function Wait-Control([string]$Name, [scriptblock]$Match) {
    $script:step = $Name
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        try { $target = & $Match } catch [ElementNotAvailableException] { $target = $null }
        if ($target) { return $target }
        Start-Sleep -Milliseconds 300
    } while ($timer.Elapsed.TotalSeconds -lt 20)
    throw 'Control timed out'
}
function Find-NamedControl([string]$Type, [string]$Pattern) {
    $controls = @(Find-Controls $Type)
    # The application sidebar and the inspection panel both have a Settings button.
    if ($Pattern -in '^(设置|Settings)$','^(关闭|Close)$') { [array]::Reverse($controls) }
    foreach ($item in $controls) {
        if ($item.Current.Name.Trim() -match $Pattern) { return $item }
    }
}
function Select-Button([string]$Name, [string]$Pattern) {
    $control = Wait-Control $Name { Find-NamedControl Button $Pattern }
    if (!$control.Current.IsEnabled) { throw 'Unexpected disabled button' }
    $action = $null
    if ($control.TryGetCurrentPattern([InvokePattern]::Pattern, [ref]$action)) {
        $action.Invoke()
    } elseif ($control.TryGetCurrentPattern([ExpandCollapsePattern]::Pattern, [ref]$action)) {
        if ($action.Current.ExpandCollapseState -eq [ExpandCollapseState]::Expanded) {
            $action.Collapse()
        } else {
            $action.Expand()
        }
    } elseif ($control.TryGetCurrentPattern([TogglePattern]::Pattern, [ref]$action)) {
        $action.Toggle()
    } else {
        Write-Output ($control.GetSupportedPatterns().ProgrammaticName -join ',')
        throw 'Unsupported button'
    }
    Start-Sleep -Milliseconds 400
}
function Set-Check([string]$Name, [string]$Pattern) {
    $control = Wait-Control $Name { Find-NamedControl CheckBox $Pattern }
    $toggle = $control.GetCurrentPattern([TogglePattern]::Pattern)
    if ($toggle.Current.ToggleState -ne [ToggleState]::Off) { throw 'Unexpected initial state' }
    $toggle.Toggle()
    Start-Sleep -Milliseconds 300
}
function Read-VisibleText {
    $texts = foreach ($item in (Find-Controls Text)) { $item.Current.Name }
    # WebView2 exposes adjacent React text nodes separately, including punctuation.
    ($texts -join '') -replace '\s+',''
}
function Assert-Text([string]$Name, [string[]]$Patterns) {
    Wait-Control $Name {
        $text = Read-VisibleText
        if ($text -match 'CANARY|@example\.invalid') { throw 'Unmasked fixture' }
        foreach ($pattern in $Patterns) {
            if ($text -notmatch ($pattern -replace '\s+','')) {
                $script:missing = $pattern
                return $false
            }
        }
        $script:missing = $null
        return $true
    } | Out-Null
}
function Show-Evidence([int]$Count) {
    if (!$embedded) {
        Select-Button 'drawings' '^(绘图|Drawings)$'
    } elseif (!(Find-NamedControl Button $dismissDrawer)) {
        Select-Button 'history drawer' $historyButton
    }
    Assert-Text 'first score' @('3/10', '缺少车轮', '主体 1/3')
    if ($Count -eq 2) { Assert-Text 'retest score' @('8/10', '车架异常', '主体 3/3') }
    Wait-Control 'PNG previews' {
        $images = @(Find-Controls Image | Where-Object { $_.Current.Name -eq '自动巡检鹈鹕静态题图' })
        $images.Count -eq $Count
    } | Out-Null
}
function Test-OfficialControls {
    Select-Button 'account tests' '^(账号测智|Account tests)$'
    Select-Button 'test history' '^(测试记录|Test history)$'
    Assert-Text 'fresh test history' @('暂无测试记录|No test history')
    Select-Button 'new test tab' '^(新建测试|New test)$'
    Select-Button 'close account tests' '^(关闭|Close)$'
    if (!$tabbed) { Select-Button 'plus menu' '/ (登录任务|Login tasks)$' }
    Select-Button 'add account' '^(添加账号|Add Account)$'
    Assert-Text 'native account dialog' @('添加 Codex 账号|Add Codex Account')
    foreach ($method in '^(官方登录|Official login)$','^OAuth ','^Token / JSON$','^(导入|Import)$') {
        Wait-Control 'native login methods' { Find-NamedControl Button $method } | Out-Null
    }
    Select-Button 'close account dialog' '^(关闭|Close)$'
    Select-Button 'dashboard' '^(仪表盘|Dashboard)$'
    Wait-Control 'left Codex' { !(Find-NamedControl Button $entry) } | Out-Null
    Select-Button 'return to Codex' '^Codex$'
    Wait-Control 'back on overview' { Find-NamedControl Button '^(账号测智|Account tests)$' } | Out-Null
    Write-Output 'Official controls passed: manual tests, empty history, add dialog and methods, dashboard navigation.'
}
try {
    $app = Get-Process -Id $AppId
    $handle = Wait-Control 'main window' {
        $app.Refresh()
        if ($app.MainWindowHandle -ne 0) { $app.MainWindowHandle }
    }
    $window = [AutomationElement]::FromHandle($handle)
    Wait-Control 'WebView document' { Find-Controls Document | Select-Object -First 1 } | Out-Null
    $qualityTab = '^(智力巡检|Model quality)$'
    $entry = '^(智力巡检|Model quality|自动巡检|Automatic checks)$'
    $overviewTab = '^(账号总览|Overview)$'
    Wait-Control 'navigation' {
        (Find-NamedControl Button $entry) -or (Find-NamedControl Button '^Codex$')
    } | Out-Null
    if (!(Find-NamedControl Button $entry)) { Select-Button 'Codex sidebar' '^Codex$' }
    Start-Sleep -Seconds 2
    $tabbed = [bool](Find-NamedControl Button $qualityTab)
    if ($tabbed) {
        $entry = $qualityTab
        foreach ($tab in $overviewTab,'^(掉线恢复|Recovery)$','^(登录任务|Login tasks)$') {
            Wait-Control 'Codex workspace tabs' { Find-NamedControl Button $tab } | Out-Null
        }
    }
    if ($Reopen -eq 2) {
        Select-Button 'offline checks' $entry
        Assert-Text 'helper unavailable' @('本机服务暂时无法连接')
        if (!$tabbed) { Select-Button 'offline task menu' '/ (登录任务|Login tasks)$' }
        Select-Button 'offline tasks' '^(登录任务|Login tasks)$'
        Assert-Text 'workbench unavailable' @('本机服务暂时无法连接')
        if ($tabbed) { Select-Button 'return from offline tasks' $overviewTab }
        Test-OfficialControls
        exit 0
    }
    if (!$Reopen) { Test-OfficialControls }
    Select-Button 'inspection entry' $entry
    $historyButton = '^(账号历史|Account history)$'
    $dismissDrawer = '^(关闭抽屉|Close drawer)$'
    if ($tabbed) { $historyButton = '^(账号历史|Account history) · ' }
    $embedded = $tabbed -or [bool](Find-NamedControl Button '返回账号总览|Back to accounts')
    if ($Reopen -eq 3) {
        Assert-Text 'read-only bridge' @('上次检查|上次巡检','本机后台只读','已是最新版本')
        if (Find-NamedControl Button '^(复测|Retest)$') { throw 'Unexpected write control' }
    } else {
        Assert-Text 'native pool snapshot' @('上次检查|上次巡检', '个人完整版|未签名测试版')
    }
    if (!$Reopen) {
        if ($tabbed) {
            Select-Button 'collapse editor' '^收起配置$'
            Select-Button 'expand editor' '^展开配置$'
            Select-Button 'inline configuration' '^保存配置$'
        } else { Select-Button 'inspection settings' '^(设置|Settings)$' }
        $mode = Wait-Control 'checks selector' { Find-NamedControl ComboBox '^(检测内容|Checks)' }
        $mode.GetCurrentPattern([ExpandCollapsePattern]::Pattern).Expand()
        $both = Wait-Control 'combined mode' { Find-NamedControl ListItem '客观题 \+ 绘图|Questions and drawing' }
        $both.GetCurrentPattern([SelectionItemPattern]::Pattern).Select()
        Start-Sleep -Milliseconds 400
        Set-Check 'synthetic recipient' 'mock\.invalid'
        $save = Wait-Control 'save settings' { Find-NamedControl Button '^(保存设置|Save settings)$' }
        if ($save.Current.IsEnabled) { throw 'Expected disabled save until consent' }
        Set-Check 'consent' '我确认|I confirm'
        Select-Button 'save' '^(保存设置|Save settings)$'
        if ($tabbed) { Wait-Control 'settings saved' { !(Find-NamedControl Button $dismissDrawer) } | Out-Null }
        if ($embedded) { Select-Button 'select member' $historyButton }
        Select-Button 'first check' '^(立即检测|Check now)$'
        Assert-Text 'confirm recipient' @('mock\.invalid')
        Select-Button 'confirm' '^(确认执行|Confirm)$'
        Assert-Text 'pending retest' @('视觉 3/10', '待复测', '连续异常 1')
        Show-Evidence 1
        if ($embedded) { Select-Button 'close evidence' $dismissDrawer }
        if ($tabbed) { Select-Button 'leave quality' $overviewTab }
        else { Select-Button 'close' '^收起面板$' }
        Select-Button 'reload quality' $entry
        if ($embedded) { Select-Button 'reopen member' $historyButton }
        Select-Button 'retest' '^(复测|Retest)$'
        Select-Button 'confirm retest' '^(确认执行|Confirm)$'
    }
    if ($tabbed -and $Reopen) { Select-Button 'persisted account history' $historyButton }
    Assert-Text 'retest result' @('视觉 8/10')
    # The previous low score remains visible in the comparison card.
    if ((Read-VisibleText) -match '连续异常 1' -or (!$tabbed -and (Read-VisibleText) -match '待复测')) { throw 'Stale anomaly' }
    Show-Evidence 2
    if (!$embedded) { Select-Button 'history' '^(记录|History)$' }
    Assert-Text 'linked rounds' @('←', '通过 2', '通过 3')
    if ($embedded) { Select-Button 'close records' $dismissDrawer }
    Select-Button 'authorization tab' '^(掉线巡检|掉线恢复|Recovery|Authorization)$'
    if ($tabbed) {
        Assert-Text 'recovery workspace' @('暂无掉线记录', '监测账号')
        Select-Button 'review recovery schedule' '^恢复设置$'
        Assert-Text 'manual pauses retained' @('保留暂停状态')
        Select-Button 'close recovery settings' $dismissDrawer
    } else {
        Assert-Text 'authorization view' @('暂无匹配的巡检记录')
        Select-Button 'close' '^收起面板$'
        Select-Button 'plus entry' '/ (登录任务|Login tasks)$'
    }
    Select-Button 'login tasks' '^(登录任务|Login tasks)$'
    Wait-Control 'masked list' {
        $visible = Read-VisibleText
        if ($visible -match 'CANARY|@example\.invalid') { throw 'Unmasked fixture' }
        ($visible -match 'd\*\*\*') -or (Find-NamedControl Button '^查看任务 · d\*\*\*')
    } | Out-Null
    if ((Read-VisibleText) -match '接码管理') { throw 'Detail exposed in list' }
    if ($Reopen -eq 3) {
        if (Find-NamedControl Button '^(接码设置|接码平台|SMS platform)$') { throw 'Unexpected SMS controls' }
    } elseif ($env:TEST_SMS_SETTINGS -eq '1') {
        Select-Button 'SMS settings' '^(接码设置|接码平台|SMS platform)$'
        Assert-Text 'masked settings' @('自定义平台', '数量不限', '0\.45')
        Select-Button 'close SMS settings' '^(接码设置|返回登录任务|Back to login tasks)$'
        Wait-Control 'SMS settings collapsed' { !(Find-NamedControl Button '^保存限额$') } | Out-Null
    }
    if (!$tabbed) { Select-Button 'details' '^任务详情$' }
    $taskDrawer = Wait-Control 'task list or legacy detail' {
        if (Find-NamedControl Button '^查看任务 · ') { return 'drawer' }
        if (Find-NamedControl Button '^(接码记录|SMS record|任务详情)$') { return 'legacy' }
        if (!$embedded) { return 'legacy' }
    }
    if ($taskDrawer -eq 'drawer') { Select-Button 'open task' '^查看任务 · ' }
    if ($embedded) { Select-Button 'SMS record' '^(接码记录|SMS record)$' }
    Assert-Text 'SMS report' @('发送请求已受理|短信请求已受理', '等待短信超时', '送达情况未知')
    if ($tabbed) {
        if ($taskDrawer -eq 'drawer') { Select-Button 'close task' $dismissDrawer }
        Select-Button 'return from tasks' $overviewTab
        Wait-Control 'official test entry' { Find-NamedControl Button '^(账号测智|Account tests)$' } | Out-Null
    } else { Select-Button 'close tasks' '^收起面板$' }
    Write-Output 'Installed UI passed via Windows accessibility controls'
} catch {
    Write-Output "Installed UI stopped at $step ($($_.Exception.GetBaseException().GetType().Name), line $($_.InvocationInfo.ScriptLineNumber))"
    if ($script:missing) { Write-Output "Expected synthetic label $script:missing" }
    if ($window) {
        foreach ($kind in 'Document','Button','ComboBox','CheckBox','ListItem','Image','Text') {
            $controls = @(Find-Controls $kind)
            $known = @($controls | Where-Object { $_.Current.Name -match 'Codex|巡检|checks|settings|设置|Questions|客观题|评分|登录|Login' })
            Write-Output "Control counts $kind $($controls.Count) relevant $($known.Count)"
        }
    }
    exit 1
}
