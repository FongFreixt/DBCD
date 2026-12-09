param(
  [string]$Source = (Join-Path $PSScriptRoot '..\src\static\tiles'),
  [string]$Master = (Join-Path $PSScriptRoot '..\artwork\tiles\blank-imagegen.png'),
  [string]$Output = (Join-Path $PSScriptRoot '..\src\static\tiles-v2')
)

Add-Type -AssemblyName System.Drawing
$Source = [IO.Path]::GetFullPath($Source)
$Master = [IO.Path]::GetFullPath($Master)
$Output = [IO.Path]::GetFullPath($Output)
[IO.Directory]::CreateDirectory($Output) | Out-Null
$masterBitmap = [Drawing.Bitmap]::new($Master)
$tileWidth = 144
$tileHeight = 192

function New-BlankTile {
  $bitmap = [Drawing.Bitmap]::new($tileWidth, $tileHeight, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.Clear([Drawing.Color]::Transparent)
    $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::HighQuality
    # Exclude the stray transparent pixels around the generated tile.
    $graphics.DrawImage($masterBitmap, [Drawing.Rectangle]::new(0, 0, $tileWidth, $tileHeight), [Drawing.Rectangle]::new(52, 71, 975, 1384), [Drawing.GraphicsUnit]::Pixel)
  } finally {
    $graphics.Dispose()
  }
  return $bitmap
}

function Get-InkAlpha([Drawing.Color]$color) {
  if ($color.A -lt 150) { return 0 }
  $r = [double]$color.R; $g = [double]$color.G; $b = [double]$color.B
  # The reference faces use dark navy, red, and green engraved ink.
  # The warm ivory background never satisfies these chroma conditions.
  $navy = ($b - $r) -ge 13 -and $r -lt 145
  $red = ($r - $g) -ge 32 -and $g -lt 155
  $green = ($g - $r) -ge 14 -and $r -lt 140
  $dark = [Math]::Max($r, [Math]::Max($g, $b)) -lt 95
  if (-not ($navy -or $red -or $green -or $dark)) { return 0 }
  $strength = if ($dark) { 1.0 } else { [Math]::Min(1.0, [Math]::Max(0.45, (185.0 - [Math]::Min($r, [Math]::Min($g, $b))) / 85.0)) }
  return [int][Math]::Round($strength * 255)
}

try {
  foreach ($suit in @('w', 't', 's')) {
    foreach ($number in 1..9) {
      $name = "$number$suit.png"
      $reference = [Drawing.Bitmap]::new((Join-Path $Source $name))
      $result = New-BlankTile
      try {
        if ($reference.Width -ne $tileWidth -or $reference.Height -ne $tileHeight) { throw "Unexpected reference size: $name" }
        for ($y = 15; $y -lt 177; $y++) {
          for ($x = 16; $x -lt 128; $x++) {
            $ink = $reference.GetPixel($x, $y)
            $alpha = Get-InkAlpha $ink
            if ($alpha -eq 0) { continue }
            $base = $result.GetPixel($x, $y)
            $ratio = $alpha / 255.0
            $r = [int][Math]::Round($ink.R * $ratio + $base.R * (1 - $ratio))
            $g = [int][Math]::Round($ink.G * $ratio + $base.G * (1 - $ratio))
            $b = [int][Math]::Round($ink.B * $ratio + $base.B * (1 - $ratio))
            $result.SetPixel($x, $y, [Drawing.Color]::FromArgb(255, $r, $g, $b))
          }
        }
        $result.Save((Join-Path $Output $name), [Drawing.Imaging.ImageFormat]::Png)
      } finally {
        $reference.Dispose()
        $result.Dispose()
      }
    }
  }
} finally {
  $masterBitmap.Dispose()
}
Write-Output "Generated 27 tile images in $Output"
