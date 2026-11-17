param(
  [string]$AssetsRoot = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$product = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\product.json') -Raw | ConvertFrom-Json

if (-not $AssetsRoot) {
  $projectRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")
  $AssetsRoot = Join-Path $projectRoot "uwp\MarkdownStudio.Uwp\Assets"
}

$AssetsRoot = (Resolve-Path -LiteralPath $AssetsRoot).Path

Add-Type -AssemblyName System.Drawing

function New-Color {
  param([string]$Hex)
  return [System.Drawing.ColorTranslator]::FromHtml($Hex)
}

function New-Path {
  param(
    [System.Drawing.RectangleF]$Rect,
    [float]$Radius
  )
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $diameter = $Radius * 2
  $path.AddArc($Rect.X, $Rect.Y, $diameter, $diameter, 180, 90)
  $path.AddArc($Rect.Right - $diameter, $Rect.Y, $diameter, $diameter, 270, 90)
  $path.AddArc($Rect.Right - $diameter, $Rect.Bottom - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($Rect.X, $Rect.Bottom - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-Font {
  param(
    [float]$Size,
    [System.Drawing.FontStyle]$Style = [System.Drawing.FontStyle]::Regular,
    [string]$Family = "Segoe UI"
  )
  return New-Object System.Drawing.Font($Family, $Size, $Style, [System.Drawing.GraphicsUnit]::Pixel)
}

function Draw-CenteredText {
  param(
    [System.Drawing.Graphics]$Graphics,
    [string]$Text,
    [System.Drawing.Font]$Font,
    [System.Drawing.Brush]$Brush,
    [System.Drawing.RectangleF]$Rect
  )
  $format = New-Object System.Drawing.StringFormat
  try {
    $format.Alignment = [System.Drawing.StringAlignment]::Center
    $format.LineAlignment = [System.Drawing.StringAlignment]::Center
    $Graphics.DrawString($Text, $Font, $Brush, $Rect, $format)
  } finally {
    $format.Dispose()
  }
}

function Draw-Mark {
  param(
    [System.Drawing.Graphics]$Graphics,
    [System.Drawing.RectangleF]$Rect,
    [bool]$DarkBackground = $true
  )

  $ink = New-Color "#232827"
  $paper = New-Color "#f6f7f3"
  $accent = New-Color "#2f8f75"
  $gold = New-Color "#d6aa3d"
  $white = [System.Drawing.Color]::White

  $base = if ($DarkBackground) { $ink } else { $paper }
  $text = if ($DarkBackground) { $white } else { $ink }

  $baseBrush = New-Object System.Drawing.SolidBrush($base)
  $accentBrush = New-Object System.Drawing.SolidBrush($accent)
  $goldBrush = New-Object System.Drawing.SolidBrush($gold)
  $textBrush = New-Object System.Drawing.SolidBrush($text)
  $path = New-Path -Rect $Rect -Radius ([Math]::Max(3, $Rect.Width * 0.12))
  try {
    $Graphics.FillPath($baseBrush, $path)
    $Graphics.FillRectangle($accentBrush, $Rect.X, $Rect.Bottom - ($Rect.Height * 0.18), $Rect.Width, $Rect.Height * 0.18)
    $Graphics.FillRectangle($goldBrush, $Rect.X + ($Rect.Width * 0.22), $Rect.Y + ($Rect.Height * 0.22), $Rect.Width * 0.56, [Math]::Max(1, $Rect.Height * 0.035))

    $fontSize = [Math]::Max(10, $Rect.Height * 0.46)
    $font = New-Font -Size $fontSize -Style ([System.Drawing.FontStyle]::Bold)
    try {
      Draw-CenteredText -Graphics $Graphics -Text "Z" -Font $font -Brush $textBrush -Rect $Rect
    } finally {
      $font.Dispose()
    }
  } finally {
    $path.Dispose()
    $baseBrush.Dispose()
    $accentBrush.Dispose()
    $goldBrush.Dispose()
    $textBrush.Dispose()
  }
}

function Save-Asset {
  param(
    [string]$Name,
    [int]$Width,
    [int]$Height,
    [scriptblock]$Painter
  )

  $bitmap = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
    & $Painter $graphics $Width $Height
    $path = Join-Path $AssetsRoot $Name
    $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "Wrote $path"
  } finally {
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

function Paint-Square {
  param([System.Drawing.Graphics]$Graphics, [int]$Width, [int]$Height)
  Draw-Mark -Graphics $Graphics -Rect (New-Object System.Drawing.RectangleF(0, 0, $Width, $Height)) -DarkBackground $true
}

function Paint-Lock {
  param([System.Drawing.Graphics]$Graphics, [int]$Width, [int]$Height)
  $transparent = [System.Drawing.Color]::FromArgb(0, 0, 0, 0)
  $Graphics.Clear($transparent)
  Draw-Mark -Graphics $Graphics -Rect (New-Object System.Drawing.RectangleF(1, 1, ($Width - 2), ($Height - 2))) -DarkBackground $true
}

function Paint-Wide {
  param([System.Drawing.Graphics]$Graphics, [int]$Width, [int]$Height)
  $paper = New-Object System.Drawing.SolidBrush((New-Color "#f6f7f3"))
  $ink = New-Object System.Drawing.SolidBrush((New-Color "#232827"))
  $muted = New-Object System.Drawing.SolidBrush((New-Color "#68736f"))
  $accent = New-Object System.Drawing.SolidBrush((New-Color "#2f8f75"))
  try {
    $Graphics.FillRectangle($paper, 0, 0, $Width, $Height)
    Draw-Mark -Graphics $Graphics -Rect (New-Object System.Drawing.RectangleF(28, 32, 86, 86)) -DarkBackground $true
    $title = New-Font -Size 19 -Style ([System.Drawing.FontStyle]::Bold)
    $subtitle = New-Font -Size 12 -Style ([System.Drawing.FontStyle]::Regular)
    try {
      $Graphics.DrawString($product.name, $title, $ink, 132, 42)
      $Graphics.DrawString("Markdown writing", $title, $ink, 132, 66)
      $Graphics.DrawString("Local UWP editor", $subtitle, $muted, 134, 106)
      $Graphics.FillRectangle($accent, 134, 124, 86, 4)
    } finally {
      $title.Dispose()
      $subtitle.Dispose()
    }
  } finally {
    $paper.Dispose()
    $ink.Dispose()
    $muted.Dispose()
    $accent.Dispose()
  }
}

function Paint-Splash {
  param([System.Drawing.Graphics]$Graphics, [int]$Width, [int]$Height)
  $paper = New-Object System.Drawing.SolidBrush((New-Color "#f6f7f3"))
  $ink = New-Object System.Drawing.SolidBrush((New-Color "#232827"))
  $muted = New-Object System.Drawing.SolidBrush((New-Color "#68736f"))
  $accent = New-Object System.Drawing.SolidBrush((New-Color "#2f8f75"))
  $line = New-Object System.Drawing.Pen((New-Color "#d9dfda"), 2)
  try {
    $Graphics.FillRectangle($paper, 0, 0, $Width, $Height)
    Draw-Mark -Graphics $Graphics -Rect (New-Object System.Drawing.RectangleF(72, 86, 128, 128)) -DarkBackground $true

    $title = New-Font -Size 30 -Style ([System.Drawing.FontStyle]::Bold)
    $subtitle = New-Font -Size 16 -Style ([System.Drawing.FontStyle]::Regular)
    $mono = New-Font -Size 13 -Style ([System.Drawing.FontStyle]::Regular) -Family "Consolas"
    try {
      $Graphics.DrawString($product.name, $title, $ink, 232, 96)
      $Graphics.DrawString("A focused UWP Markdown editor", $subtitle, $muted, 236, 140)
      $Graphics.FillRectangle($accent, 238, 170, 132, 5)
      $Graphics.DrawLine($line, 238, 202, 520, 202)
      $Graphics.DrawString("# write", $mono, $muted, 240, 212)
      $Graphics.DrawString("- preview", $mono, $muted, 338, 212)
      $Graphics.DrawString('`sync`', $mono, $muted, 462, 212)
    } finally {
      $title.Dispose()
      $subtitle.Dispose()
      $mono.Dispose()
    }
  } finally {
    $paper.Dispose()
    $ink.Dispose()
    $muted.Dispose()
    $accent.Dispose()
    $line.Dispose()
  }
}

Save-Asset -Name "LockScreenLogo.png" -Width 24 -Height 24 -Painter ${function:Paint-Lock}
Save-Asset -Name "Square44x44Logo.png" -Width 44 -Height 44 -Painter ${function:Paint-Square}
Save-Asset -Name "StoreLogo.png" -Width 50 -Height 50 -Painter ${function:Paint-Square}
Save-Asset -Name "Square150x150Logo.png" -Width 150 -Height 150 -Painter ${function:Paint-Square}
Save-Asset -Name "Wide310x150Logo.png" -Width 310 -Height 150 -Painter ${function:Paint-Wide}
Save-Asset -Name "SplashScreen.png" -Width 620 -Height 300 -Painter ${function:Paint-Splash}
