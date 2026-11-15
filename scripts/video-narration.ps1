$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$mediaRoot = Join-Path (Split-Path -Parent $PSScriptRoot) 'artifacts/media'
New-Item -ItemType Directory -Path $mediaRoot -Force | Out-Null
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Zira Desktop')
$synth.Rate = 1
$lines = @(
  'Meet Monotap. Your people, within reach.',
  'Create an account with a unique name, your school username, and a password.',
  'Choose someone you trust. Enter their number and check that the details are correct.',
  'Your dashboard keeps that person one tap away. Tap Call, then confirm in your phone''s dialer.',
  'Add familiar people to your circle. Choose which contact should be your one tap contact.',
  'Your account includes two call button uses every twenty four hours. Opening the dialer uses one.',
  'Install the Android app or web app, and keep Monotap close.'
)
for ($index = 0; $index -lt $lines.Count; $index++) {
  $synth.SetOutputToWaveFile((Join-Path $mediaRoot "voice-$index.wav"))
  $synth.Speak($lines[$index])
  $synth.SetOutputToNull()
}
$synth.Dispose()
Write-Output 'Saved local tutorial narration.'
