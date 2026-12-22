$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $s.SelectVoice('Microsoft Huihui Desktop')
    $s.Rate=0
    $dir=Join-Path $PSScriptRoot '../temp/paw-voice'
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    foreach ($char in ('哈基米小鱼干藏哪里左爪空右怎么在我嘴喵纸箱子挤一脑袋代带进去了屁股不同意'.ToCharArray() | Select-Object -Unique)) {
        $s.SetOutputToWaveFile((Join-Path $dir "$char.wav"))
        $s.Speak([string]$char)
        $s.SetOutputToNull()
    }
} finally { $s.Dispose() }

