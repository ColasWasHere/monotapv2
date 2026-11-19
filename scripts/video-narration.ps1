$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$mediaRoot = Join-Path (Split-Path -Parent $PSScriptRoot) 'artifacts/media'
New-Item -ItemType Directory -Path $mediaRoot -Force | Out-Null
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Zira Desktop')
$synth.Rate = 1
$lines = @(
  'Your person. One tap away.',
  'Enter your student details. Check your inbox and enter the six digit code.',
  'Save a name and phone number. Check the number before saving.',
  'Allow location when calling. If unavailable, available network details are included.',
  'Monotap opens your phone''s dialer. Confirm the actual call there.',
  'Monitors review call locations. Administrators also manage access and call grants.',
  'Compare Free, Pro, and Ultra. Eligible plans unlock themes. Your allowance appears in the app.',
  'Install the Android app. Safari: Share, then Add to Home Screen.'
)
for ($index = 0; $index -lt $lines.Count; $index++) {
  $synth.SetOutputToWaveFile((Join-Path $mediaRoot "voice-$index.wav"))
  $synth.Speak($lines[$index])
  $synth.SetOutputToNull()
}
$synth.Dispose()
Write-Output 'Saved local tutorial narration.'
