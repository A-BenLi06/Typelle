param(
    [Parameter(Mandatory = $true)][int]$VsProcessId,
    [Parameter(Mandatory = $true)][string]$ScriptPath,
    [Parameter(Mandatory = $true)][string]$OutputPath,
    [ValidateRange(1, 60)][int]$TimeoutSeconds = 30
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'vs-debug.ps1') -VsProcessId $VsProcessId -Action Status | Out-Null
$editorInvocationFilter = [EditorOleMessageFilter]::Register()
$editorTemporaryBreakpoint = $null
function Read-EditorExpression([string]$text) {
    $expression = $editorVsDte.Debugger.GetExpression($text, $false, 10000)
    if (-not $expression.IsValidValue) {
        $message = @($expression.DataMembers | Where-Object Name -eq 'Message' | ForEach-Object Value)
        throw ('Debugger evaluation failed: ' + $expression.Value + ' ' + ($message -join ' '))
    }
    return $expression.Value
}
function Select-EditorFrame {
    if ($editorVsDte.Debugger.CurrentStackFrame.Language -eq 'C#' -and
        $editorVsDte.Debugger.CurrentStackFrame.FunctionName.StartsWith('MarkdownStudio.Uwp.') -and
        $editorVsDte.Debugger.CurrentStackFrame.FunctionName -ne 'MarkdownStudio.Uwp.Program.Main') { return }
    foreach ($program in $editorAppProcess.Programs) {
        foreach ($thread in $program.Threads) {
            foreach ($frame in $thread.StackFrames) {
                if ($frame.Language -ne 'C#' -or -not $frame.FunctionName.StartsWith('MarkdownStudio.Uwp.')) { continue }
                if ($frame.FunctionName -eq 'MarkdownStudio.Uwp.Program.Main') {
                    continue
                }
                $editorVsDte.Debugger.CurrentThread = $thread
                $editorVsDte.Debugger.CurrentStackFrame = $frame
                return
            }
        }
    }
    throw 'Pause in MainPage or NativeDebugHarness application code before invoking a native script.'
}
try {
    $editorSolutionDirectory = (Split-Path -Parent $editorVsDte.Solution.FullName) + [IO.Path]::DirectorySeparatorChar
    $editorAppProcesses = @($editorVsDte.Debugger.DebuggedProcesses | Where-Object {
        $_.Name.StartsWith($editorSolutionDirectory, [StringComparison]::OrdinalIgnoreCase)
    })
    if ($editorAppProcesses.Count -ne 1) { throw 'Expected exactly one debugged application from this solution.' }
    $editorAppProcess = $editorAppProcesses[0]
    if ($editorVsDte.Debugger.CurrentProcess.ProcessID -ne $editorAppProcess.ProcessID) {
        $editorVsDte.Debugger.CurrentProcess = $editorAppProcess
    }
    $editorHarnessPath = Join-Path (Split-Path -Parent $editorSolutionDirectory.TrimEnd('\')) 'tests\native-debug\NativeDebugHarness.cs'
    $editorHarnessLines = [IO.File]::ReadAllLines($editorHarnessPath)
    if ($editorVsDte.Debugger.CurrentMode -ne 2 -or
        $editorVsDte.Debugger.CurrentStackFrame.FunctionName -eq 'MarkdownStudio.Uwp.Program.Main') {
        $editorTickLine = 0
        for ($editorLineIndex = 0; $editorLineIndex -lt $editorHarnessLines.Length; $editorLineIndex++) {
            if ($editorHarnessLines[$editorLineIndex].Contains('if (Pending != 0 || Request == null)')) {
                $editorTickLine = $editorLineIndex + 1; break
            }
        }
        if (-not $editorTickLine) { throw 'The native UI timer statement was not found.' }
        $editorExistingTick = @($editorVsDte.Debugger.Breakpoints | Where-Object { $_.File -eq $editorHarnessPath -and $_.FileLine -eq $editorTickLine })
        $editorCreatedTick = $null
        try {
            if ($editorExistingTick.Count -eq 0) {
                $editorVsDte.Debugger.Breakpoints.Add('', $editorHarnessPath, $editorTickLine) | Out-Null
                $editorCreatedTick = @($editorVsDte.Debugger.Breakpoints | Where-Object { $_.File -eq $editorHarnessPath -and $_.FileLine -eq $editorTickLine })[0]
            }
            if ($editorVsDte.Debugger.CurrentMode -eq 2) { $editorVsDte.Debugger.Go($false) }
            $editorContextDeadline = [DateTimeOffset]::UtcNow.AddSeconds($TimeoutSeconds)
            while ($editorVsDte.Debugger.CurrentMode -eq 3 -and [DateTimeOffset]::UtcNow -lt $editorContextDeadline) { Start-Sleep -Milliseconds 100 }
            if ($editorVsDte.Debugger.CurrentMode -ne 2) { throw 'The application did not reach its native UI timer breakpoint.' }
        } finally { if ($editorCreatedTick) { $editorCreatedTick.Delete() } }
    }
    Select-EditorFrame
    if ((Read-EditorExpression 'MarkdownStudio.Uwp.NativeDebugHarness.Pending') -ne '0' -or
        (Read-EditorExpression 'MarkdownStudio.Uwp.NativeDebugHarness.Request') -ne 'null') {
        throw 'A previous evaluation is pending. Resume the app and wait for it to complete first.'
    }
    $editorHarnessPath = Join-Path (Split-Path -Parent $editorSolutionDirectory.TrimEnd('\')) 'tests\native-debug\NativeDebugHarness.cs'
    $editorHarnessLines = [IO.File]::ReadAllLines($editorHarnessPath)
    $editorCompletionLine = 0
    for ($editorLineIndex = 0; $editorLineIndex -lt $editorHarnessLines.Length; $editorLineIndex++) {
        if ($editorHarnessLines[$editorLineIndex].Contains('Debug.WriteLine(')) {
            $editorCompletionLine = $editorLineIndex + 1; break
        }
    }
    if (-not $editorCompletionLine) { throw 'The native evaluation completion statement was not found.' }
    $editorCompletionBreakpoints = @($editorVsDte.Debugger.Breakpoints | Where-Object {
        $_.File -eq $editorHarnessPath -and $_.FileLine -eq $editorCompletionLine
    })
    if ($editorCompletionBreakpoints.Count -eq 0) {
        $editorVsDte.Debugger.Breakpoints.Add('', $editorHarnessPath, $editorCompletionLine) | Out-Null
        $editorTemporaryBreakpoint = @($editorVsDte.Debugger.Breakpoints | Where-Object {
            $_.File -eq $editorHarnessPath -and $_.FileLine -eq $editorCompletionLine
        })[0]
    }
    $editorScript = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $ScriptPath).Path)
    $editorScriptLiteral = ConvertTo-Json -InputObject $editorScript -Compress -EscapeHandling EscapeNonAscii
    $null = Read-EditorExpression ('MarkdownStudio.Uwp.NativeDebugHarness.Request = ' + $editorScriptLiteral)
    $editorVsDte.Debugger.Go($false)
    $editorDeadline = [DateTimeOffset]::UtcNow.AddSeconds($TimeoutSeconds)
    while ($editorVsDte.Debugger.CurrentMode -eq 3 -and [DateTimeOffset]::UtcNow -lt $editorDeadline) {
        Start-Sleep -Milliseconds 100
    }
    if ($editorVsDte.Debugger.CurrentMode -ne 2) { throw 'Native evaluation did not reach its completion breakpoint.' }
    Select-EditorFrame
    if ($editorVsDte.Debugger.CurrentStackFrame.FunctionName -ne 'MarkdownStudio.Uwp.NativeDebugHarness.OnCompleted') {
        throw ('Unexpected breakpoint: ' + $editorVsDte.Debugger.CurrentStackFrame.FunctionName)
    }
    $editorNativeError = Read-EditorExpression 'MarkdownStudio.Uwp.NativeDebugHarness.Error'
    if ($editorNativeError -ne 'null') { throw ('WebView evaluation failed: ' + $editorNativeError) }
    $editorResultLength = [int](Read-EditorExpression 'MarkdownStudio.Uwp.NativeDebugHarness.ResultBase64Length')
    $editorResultBuilder = [Text.StringBuilder]::new()
    for ($editorOffset = 0; $editorOffset -lt $editorResultLength; $editorOffset += 1000) {
        $editorCount = [Math]::Min(1000, $editorResultLength - $editorOffset)
        $editorSegmentLiteral = Read-EditorExpression ('MarkdownStudio.Uwp.NativeDebugHarness.ResultBase64.Substring(' + $editorOffset + ',' + $editorCount + ')')
        [void]$editorResultBuilder.Append(($editorSegmentLiteral | ConvertFrom-Json))
    }
    $editorAbsoluteOutput = [IO.Path]::GetFullPath($OutputPath)
    [IO.File]::WriteAllText($editorAbsoluteOutput, [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($editorResultBuilder.ToString())), [Text.UTF8Encoding]::new($false))
    $editorRequestId = Read-EditorExpression 'MarkdownStudio.Uwp.NativeDebugHarness.RequestId'
    [pscustomobject]@{ RequestId = $editorRequestId; ResultLength = $editorResultLength; OutputPath = $editorAbsoluteOutput } | ConvertTo-Json
} finally {
    if ($editorTemporaryBreakpoint) { $editorTemporaryBreakpoint.Delete() }
    [EditorOleMessageFilter]::Restore($editorInvocationFilter)
}
