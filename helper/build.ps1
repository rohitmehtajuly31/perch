$fw = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$md = "$env:WINDIR\System32\WinMetadata"
& "$fw\csc.exe" /nologo /optimize /target:winexe /platform:x64 "/out:$PSScriptRoot\perch-helper.exe" `
  "/r:$fw\WPF\UIAutomationClient.dll" "/r:$fw\WPF\UIAutomationTypes.dll" "/r:$fw\WPF\WindowsBase.dll" `
  "/r:$fw\System.Runtime.dll" "/r:$fw\System.Runtime.WindowsRuntime.dll" "/r:$fw\System.Runtime.InteropServices.WindowsRuntime.dll" `
  "/r:$md\Windows.Foundation.winmd" "/r:$md\Windows.Graphics.winmd" "/r:$md\Windows.Media.winmd" "/r:$md\Windows.Storage.winmd" "/r:$md\Windows.Globalization.winmd" `
  /r:System.Drawing.dll /r:System.Windows.Forms.dll "$PSScriptRoot\PerchHelper.cs" "$PSScriptRoot\PerchRead.cs"
exit $LASTEXITCODE
