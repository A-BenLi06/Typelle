param(
    [Parameter(Mandatory = $true)][int]$VsProcessId,
    [ValidateSet('Status', 'Threads', 'Breakpoints', 'Properties', 'SetProperty', 'AddBreakpoint', 'RemoveBreakpoint', 'Break', 'Continue', 'Evaluate', 'EvaluateNative', 'Command')][string]$Action = 'Status',
    [string]$ExpressionFile,
    [string]$PropertyName,
    [string]$PropertyValue,
    [string]$BreakpointFile,
    [int]$BreakpointLine,
    [string]$Command,
    [string]$CommandArguments = ''
)
$ErrorActionPreference = 'Stop'
if ([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') { throw 'Run this tool with pwsh -STA.' }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("00000016-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IEditorOleMessageFilter {
    [PreserveSig] int HandleInComingCall(int callType, IntPtr caller, int tickCount, IntPtr info);
    [PreserveSig] int RetryRejectedCall(IntPtr callee, int tickCount, int rejectType);
    [PreserveSig] int MessagePending(IntPtr callee, int tickCount, int pendingType);
}
[ComVisible(true)]
public sealed class EditorOleMessageFilter : IEditorOleMessageFilter {
    [DllImport("ole32.dll")] private static extern int CoRegisterMessageFilter(IEditorOleMessageFilter current, out IEditorOleMessageFilter previous);
    public static IEditorOleMessageFilter Register() { IEditorOleMessageFilter previous; Marshal.ThrowExceptionForHR(CoRegisterMessageFilter(new EditorOleMessageFilter(), out previous)); return previous; }
    public static void Restore(IEditorOleMessageFilter previous) { IEditorOleMessageFilter unused; CoRegisterMessageFilter(previous, out unused); }
    public int HandleInComingCall(int type, IntPtr caller, int ticks, IntPtr info) { return 0; }
    public int RetryRejectedCall(IntPtr callee, int ticks, int type) { return ticks < 6000 && (type==1 || type==2) ? 100 : -1; }
    public int MessagePending(IntPtr callee, int ticks, int type) { return 2; }
}
public static class EditorVsRunningObject {
    [DllImport("ole32.dll")] private static extern int GetRunningObjectTable(int reserved, out IRunningObjectTable table);
    [DllImport("ole32.dll")] private static extern int CreateBindCtx(int reserved, out IBindCtx context);
    public static object Find(int processId) {
        IRunningObjectTable table;
        Marshal.ThrowExceptionForHR(GetRunningObjectTable(0, out table));
        IEnumMoniker enumerator;
        table.EnumRunning(out enumerator);
        IMoniker[] current = new IMoniker[1];
        while (enumerator.Next(1, current, IntPtr.Zero) == 0) {
            IBindCtx context;
            Marshal.ThrowExceptionForHR(CreateBindCtx(0, out context));
            string name;
            current[0].GetDisplayName(context, null, out name);
            Marshal.ReleaseComObject(context);
            if (name == "!VisualStudio.DTE.14.0:" + processId) {
                object instance;
                Marshal.ThrowExceptionForHR(table.GetObject(current[0], out instance));
                if (instance == null) throw new InvalidOperationException("VS2015 did not return its automation object.");
                return instance;
            }
        }
        throw new InvalidOperationException("The requested VS2015 instance was not registered in the running object table.");
    }
}
'@
$editorPreviousOleFilter = [EditorOleMessageFilter]::Register()
try {
$editorVsDte = [EditorVsRunningObject]::Find($VsProcessId)
if (-not $editorVsDte.Version) { throw "The VS2015 automation object is unavailable; the IDE may be busy or showing a modal dialog." }
if ($Action -in 'Break', 'Continue', 'Evaluate', 'EvaluateNative') {
    $solutionDirectory = (Split-Path -Parent $editorVsDte.Solution.FullName) + [IO.Path]::DirectorySeparatorChar
    $appProcesses = @($editorVsDte.Debugger.DebuggedProcesses | Where-Object { $_.Name.StartsWith($solutionDirectory, [StringComparison]::OrdinalIgnoreCase) })
    if ($appProcesses.Count -ne 1) { throw "Expected exactly one debugged process from this solution." }
    if ($editorVsDte.Debugger.CurrentProcess.ProcessID -ne $appProcesses[0].ProcessID) {
        $editorVsDte.Debugger.CurrentProcess = $appProcesses[0]
    }
    if ($Action -in 'Evaluate', 'EvaluateNative') {
        $selected = $editorVsDte.Debugger.CurrentStackFrame.Language -eq 'C#' -and
            $editorVsDte.Debugger.CurrentStackFrame.FunctionName -ne 'MarkdownStudio.Uwp.Program.Main'
        $fallback = $null
        if (-not $selected) {
            foreach ($program in $appProcesses[0].Programs) {
                foreach ($thread in $program.Threads) {
                    foreach ($frame in $thread.StackFrames) {
                        if ($frame.Language -ne 'C#') { continue }
                        if ($frame.FunctionName -eq 'MarkdownStudio.Uwp.Program.Main') {
                            $fallback = @{ Thread = $thread; Frame = $frame }
                            continue
                        }
                        $editorVsDte.Debugger.CurrentThread = $thread
                        $editorVsDte.Debugger.CurrentStackFrame = $frame
                        $selected = $true
                        break
                    }
                    if ($selected) { break }
                }
                if ($selected) { break }
            }
        }
        if (-not $selected -and $Action -eq 'EvaluateNative') { throw 'Use Invoke-NativeScript.ps1 to queue requests in the application UI context.' }
        if (-not $selected -and $fallback) {
            $editorVsDte.Debugger.CurrentThread = $fallback.Thread
            $editorVsDte.Debugger.CurrentStackFrame = $fallback.Frame
            $selected = $true
        }
        if (-not $selected) { throw "No stopped C# frame is available for debugger evaluation." }
    }
}
switch ($Action) {
    'Status' {
        $debugged = @()
        foreach ($item in $editorVsDte.Debugger.DebuggedProcesses) {
            $debugged += [pscustomobject]@{ Id = $item.ProcessID; Name = $item.Name }
        }
        [pscustomobject]@{
            Version = $editorVsDte.Version
            Solution = $editorVsDte.Solution.FullName
            Configuration = $editorVsDte.Solution.SolutionBuild.ActiveConfiguration.Name
            Platform = $editorVsDte.Solution.SolutionBuild.ActiveConfiguration.PlatformName
            LastBuildInfo = $editorVsDte.Solution.SolutionBuild.LastBuildInfo
            StartupProjects = $editorVsDte.Solution.SolutionBuild.StartupProjects
            DebuggerMode = $editorVsDte.Debugger.CurrentMode
            DebuggedProcesses = $debugged
        } | ConvertTo-Json -Depth 6
    }
    'Threads' {
        $threads = @()
        foreach ($process in $editorVsDte.Debugger.DebuggedProcesses) {
          foreach ($program in $process.Programs) {
            foreach ($thread in $program.Threads) {
                $frames = @()
                foreach ($frame in $thread.StackFrames) {
                    $frames += [pscustomobject]@{ Name = $frame.FunctionName; Language = $frame.Language; FrameId = $frame.ID }
                }
                $threads += [pscustomobject]@{ ProcessId = $process.ProcessID; Program = $program.Name; ThreadId = $thread.ID; Name = $thread.Name; Frames = $frames }
            }
          }
        }
        [pscustomobject]@{ Mode = $editorVsDte.Debugger.CurrentMode; CurrentProcess = $editorVsDte.Debugger.CurrentProcess.Name; CurrentProgram = $editorVsDte.Debugger.CurrentProgram.Name; CurrentThread = $editorVsDte.Debugger.CurrentThread.ID; CurrentFrame = $editorVsDte.Debugger.CurrentStackFrame.FunctionName; CurrentLanguage = $editorVsDte.Debugger.CurrentStackFrame.Language; Threads = $threads } | ConvertTo-Json -Depth 8
    }
    'Breakpoints' {
        $items = @()
        foreach ($bp in $editorVsDte.Debugger.Breakpoints) {
            $items += [pscustomobject]@{ Name = $bp.Name; File = $bp.File; Line = $bp.FileLine; Enabled = $bp.Enabled; Children = $bp.Children.Count }
        }
        $items | ConvertTo-Json -Depth 4
    }
    'Properties' {
        $properties = @()
        $project = $editorVsDte.Solution.Projects.Item(1)
        foreach ($item in $project.ConfigurationManager.ActiveConfiguration.Properties) {
            if ($item.Name -match 'Debug|Platform|Launch|Machine|Device') {
                try { $value = $item.Value } catch { $value = $_.Exception.Message }
                $properties += [pscustomobject]@{ Name = $item.Name; Value = $value }
            }
        }
        $properties | ConvertTo-Json -Depth 4
    }
    'SetProperty' {
        $property = $editorVsDte.Solution.Projects.Item(1).ConfigurationManager.ActiveConfiguration.Properties.Item($PropertyName)
        $property.Value = [string]$PropertyValue
        [pscustomobject]@{ Name = $property.Name; Value = $property.Value } | ConvertTo-Json
    }
    'AddBreakpoint' {
        $breakpoints = $editorVsDte.Debugger.Breakpoints.Add('', $BreakpointFile, $BreakpointLine)
        [pscustomobject]@{ Added = $breakpoints.Count; File = $BreakpointFile; Line = $BreakpointLine } | ConvertTo-Json
    }
    'RemoveBreakpoint' {
        foreach ($breakpoint in @($editorVsDte.Debugger.Breakpoints)) {
            if ($breakpoint.File -eq $BreakpointFile -and $breakpoint.FileLine -eq $BreakpointLine) { $breakpoint.Delete() }
        }
    }
    'Break' { $editorVsDte.Debugger.Break($true) }
    'Continue' { $editorVsDte.Debugger.Go($false) }
    { $_ -in 'Evaluate', 'EvaluateNative' } {
        $expression = Get-Content -LiteralPath $ExpressionFile -Raw
        if ($Action -eq 'EvaluateNative') {
            $literal = ConvertTo-Json -InputObject $expression -Compress -EscapeHandling EscapeNonAscii
            $expression = 'MarkdownStudio.Uwp.NativeDebugHarness.Request = ' + $literal
        }
        $result = $editorVsDte.Debugger.GetExpression($expression, $false, 15000)
        [pscustomobject]@{ Valid = $result.IsValidValue; Value = $result.Value; Type = $result.Type; Name = $result.Name } | ConvertTo-Json -Depth 4
        if (-not $result.IsValidValue) { throw "Debugger expression evaluation failed." }
    }
    'Command' { $editorVsDte.ExecuteCommand($Command, $CommandArguments) }
}
} finally {
    [EditorOleMessageFilter]::Restore($editorPreviousOleFilter)
}
