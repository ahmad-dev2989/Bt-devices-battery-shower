$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$assetsDir = Join-Path $root "assets"
if (-not (Test-Path $assetsDir)) {
    New-Item -ItemType Directory -Path $assetsDir -Force | Out-Null
}

$srcLogoPath = Join-Path $assetsDir "source-logo.png"
if (-not (Test-Path $srcLogoPath)) {
    throw "Missing source logo at $srcLogoPath"
}

$srcBmp = [System.Drawing.Bitmap]::FromFile($srcLogoPath)

function New-RoundedRectPath {
    param([float]$x, [float]$y, [float]$w, [float]$h, [float]$r)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function Render-LogoBitmap {
    param([int]$size)
    $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $pad = [float]($size * 0.04)
    $w = [float]($size - $pad * 2)
    $h = $w
    $radius = [float]($size * 0.22)
    $clipPath = New-RoundedRectPath $pad $pad $w $h $radius

    # Fill rounded squircle with exact logo background color (#212121)
    $bgBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 33, 33, 33))
    $g.FillPath($bgBrush, $clipPath)

    $g.SetClip($clipPath)

    # Crop tightly around the battery + lightning emblem (excluding bottom text)
    $srcRect = New-Object System.Drawing.RectangleF 340, 175, 445, 445
    $dstRect = New-Object System.Drawing.RectangleF $pad, $pad, $w, $h
    $g.DrawImage($srcBmp, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)

    $g.ResetClip()

    # Subtle edge highlight for clean definition on dark/light taskbars
    $rimPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(70, 255, 255, 255)), ([Math]::Max(1.0, $size * 0.02))
    $g.DrawPath($rimPen, $clipPath)

    $rimPen.Dispose()
    $bgBrush.Dispose()
    $clipPath.Dispose()
    $g.Dispose()
    return $bmp
}

# Save 32x32 tray icon and 128x128 emblem preview
$trayBmp = Render-LogoBitmap 32
$trayPath = Join-Path $assetsDir "tray-icon.png"
$trayBmp.Save($trayPath, [System.Drawing.Imaging.ImageFormat]::Png)
$trayBmp.Dispose()

$emblemBmp = Render-LogoBitmap 128
$emblemPath = Join-Path $assetsDir "logo-emblem.png"
$emblemBmp.Save($emblemPath, [System.Drawing.Imaging.ImageFormat]::Png)
$emblemBmp.Dispose()

# Build multi-resolution ICO
$sizes = @(256, 64, 48, 32, 16)
$icoPath = Join-Path $assetsDir "icon.ico"
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)

$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$sizes.Count)

$pngStreams = @()
foreach ($sz in $sizes) {
    $bmp = Render-LogoBitmap $sz
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    $pngStreams += ,($ms.ToArray())
    $ms.Dispose()
}

$offset = 6 + (16 * $sizes.Count)
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $sz = $sizes[$i]
    $bytes = $pngStreams[$i]
    $dimByte = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
    $bw.Write($dimByte)
    $bw.Write($dimByte)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([uint16]1)
    $bw.Write([uint16]32)
    $bw.Write([uint32]$bytes.Length)
    $bw.Write([uint32]$offset)
    $offset += $bytes.Length
}

foreach ($bytes in $pngStreams) {
    $bw.Write($bytes)
}

$bw.Flush()
$bw.Dispose()
$fs.Dispose()
$srcBmp.Dispose()

Write-Host "Generated $icoPath, $trayPath, and $emblemPath from source-logo.png"
