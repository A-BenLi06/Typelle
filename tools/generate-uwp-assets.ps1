param(
  [string]$AssetsRoot = (Join-Path $PSScriptRoot '..\uwp\MarkdownStudio.Uwp\Assets'),
  [string]$BrandRoot = (Join-Path $PSScriptRoot '..\brand')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$product = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\product.json') -Raw | ConvertFrom-Json
$AssetsRoot = [System.IO.Directory]::CreateDirectory($AssetsRoot).FullName
$BrandRoot = [System.IO.Directory]::CreateDirectory($BrandRoot).FullName

Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName PresentationCore

function New-Brush([string]$Color) {
  [System.Windows.Media.SolidColorBrush]::new([System.Windows.Media.ColorConverter]::ConvertFromString($Color))
}

function New-Mark($Parts) {
  $drawing = [System.Windows.Media.DrawingGroup]::new()
  foreach ($part in $Parts) {
    $shape = [System.Windows.Media.Geometry]::Parse($part.Path)
    $pen = if ($part.ContainsKey('Outline')) { [System.Windows.Media.Pen]::new((New-Brush $part.Outline), 2.5) }
    $drawing.Children.Add([System.Windows.Media.GeometryDrawing]::new((New-Brush $part.Color), $pen, $shape))
  }
  $drawing.Freeze()
  $drawing
}

# These paths use a 100-unit square. The letter is drawn as part of the mark
# so its shape remains stable when the product text or installed fonts change.
$typelleParts = @(
  @{ Color = '#b1b7c9'; Path = 'M 4,27 C 4,15 13,7 24,6 L 66,3 C 73,2 77,6 77,13 L 77,65 C 77,73 71,80 64,80 H 13 C 8,80 4,77 4,72 Z' }
  @{ Color = '#282e39'; Path = 'M 15,38 C 15,27 24,18 35,17 L 86,14 C 92,13 96,17 96,23 V 66 C 96,72 94,76 90,80 L 74,95 C 71,98 67,99 62,99 H 24 C 19,99 15,96 15,90 Z' }
  @{ Color = '#586af4'; Path = 'M 70,81 C 70,75 74,71 80,71 H 89 C 93,71 96,68 96,64 V 66 C 96,72 94,76 90,80 L 74,95 C 71,98 67,99 63,99 C 68,97 70,94 70,89 Z' }
  @{ Color = '#ffffff'; Path = 'M 38,29 H 78 L 76,38 H 74 C 73,36 72,35 69,35 H 61 L 54,58 C 53,60 54,62 55,63 H 42 C 44,62 45,60 46,58 L 53,35 H 45 C 42,35 40,36 38,38 H 35 Z' }
  @{ Color = '#b1b7c9'; Path = 'M 29,70 H 64 A 2.4,2.4 0 0 1 64,74.8 H 29 A 2.4,2.4 0 0 1 29,70 Z M 33,81 H 53 A 2.4,2.4 0 0 1 53,85.8 H 33 A 2.4,2.4 0 0 1 33,81 Z' }
)
$typelleMark = New-Mark $typelleParts
$shellParts = $typelleParts | ForEach-Object { $_.Clone() }
$shellParts[1].Outline = '#8490ac'
$shellParts[2].Outline = '#586af4'
$shellMark = New-Mark $shellParts
$plumeMark = New-Mark @(
  @{ Color = '#a7afc7'; Path = 'M 11,92 C 17,85 26,83 35,84 L 51,85 C 57,86 60,85 64,82 L 80,70 C 81,69 83,69 86,70 C 88,70 87,72 85,73 L 77,78 L 84,79 C 86,79 86,80 84,81 L 59,96 C 56,98 52,98 48,97 Z' }
  @{ Color = '#7069f4'; Path = 'M 22,79 C 34,66 48,64 58,62 C 62,61 64,61 67,59 L 85,60 L 70,68 C 67,70 64,70 60,70 C 47,69 33,72 22,79 Z' }
  @{ Color = '#282e49'; Path = 'M 2,98 C 6,74 11,51 22,34 C 38,10 66,13 86,7 C 93,5 97,2 98,0 C 97,22 85,42 71,49 C 65,53 56,55 49,57 C 34,60 23,68 15,78 C 26,56 44,41 63,28 C 28,41 13,60 2,98 Z' }
)

$wordmarkBrush = New-Brush '#232939'
$typeface = [System.Windows.Media.Typeface]::new(
  [System.Windows.Media.FontFamily]::new('Segoe UI'),
  [System.Windows.FontStyles]::Normal,
  [System.Windows.FontWeights]::Bold,
  [System.Windows.FontStretches]::Normal
)
$wordmarkText = [System.Windows.Media.FormattedText]::new(
  $product.name, [System.Globalization.CultureInfo]::InvariantCulture,
  [System.Windows.FlowDirection]::LeftToRight, $typeface, 100, $wordmarkBrush, 1.0
)
$wordmark = $wordmarkText.BuildGeometry([System.Windows.Point]::new(0, 0))
$wordmarkBounds = $wordmark.Bounds

function Draw-Mark($Context, $Mark, [double]$X, [double]$Y, [double]$Size) {
  $scale = $Size / 100
  $Context.PushTransform([System.Windows.Media.TranslateTransform]::new($X, $Y))
  $Context.PushTransform([System.Windows.Media.ScaleTransform]::new($scale, $scale))
  $Context.DrawDrawing($Mark)
  $Context.Pop()
  $Context.Pop()
}

function Draw-Wordmark($Context, [double]$X, [double]$Y, [double]$Height) {
  $scale = $Height / $wordmarkBounds.Height
  $Context.PushTransform([System.Windows.Media.TranslateTransform]::new(
    $X - $wordmarkBounds.X * $scale, $Y - $wordmarkBounds.Y * $scale
  ))
  $Context.PushTransform([System.Windows.Media.ScaleTransform]::new($scale, $scale))
  $Context.DrawGeometry($wordmarkBrush, $null, $wordmark)
  $Context.Pop()
  $Context.Pop()
}

function Draw-Lockup($Context, [double]$Width, [double]$Height) {
  $wordmarkRatio = $wordmarkBounds.Width / $wordmarkBounds.Height
  $size = [Math]::Min($Height * 0.64, $Width * 0.81 / (1.19 + $wordmarkRatio * 0.62))
  $textHeight = $size * 0.62
  $textWidth = $textHeight * $wordmarkRatio
  $left = ($Width - $size * 1.19 - $textWidth) / 2
  Draw-Mark $Context $typelleMark $left (($Height - $size) / 2) $size
  Draw-Wordmark $Context ($left + $size * 1.19) (($Height - $textHeight) / 2) $textHeight
}

function Draw-StackedLockup($Context, [double]$Width, [double]$Height) {
  $size = $Height * 0.49
  $textHeight = [Math]::Min($Height * 0.12, $Width * 0.76 * $wordmarkBounds.Height / $wordmarkBounds.Width)
  $textWidth = $textHeight * $wordmarkBounds.Width / $wordmarkBounds.Height
  $gap = $Height * 0.075
  $top = ($Height - $size - $gap - $textHeight) / 2
  Draw-Mark $Context $typelleMark (($Width - $size) / 2) $top $size
  Draw-Wordmark $Context (($Width - $textWidth) / 2) ($top + $size + $gap) $textHeight
}

function Save-Asset($Root, $Name, [int]$Width, [int]$Height, [scriptblock]$Paint) {
  $visual = [System.Windows.Media.DrawingVisual]::new()
  $context = $visual.RenderOpen()
  try {
    & $Paint $context $Width $Height
  } finally {
    $context.Close()
  }

  $bitmap = [System.Windows.Media.Imaging.RenderTargetBitmap]::new($Width, $Height, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($visual)
  $encoder = [System.Windows.Media.Imaging.PngBitmapEncoder]::new()
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $path = Join-Path $Root $Name
  $stream = [System.IO.File]::Create($path)
  try {
    $encoder.Save($stream)
  } finally {
    $stream.Dispose()
  }
  Write-Host "Wrote $path"
}

$squarePaint = {
  param($context, $width, $height)
  $size = $width * 0.84
  Draw-Mark $context $typelleMark (($width - $size) / 2) (($height - $size) / 2) $size
}
$mediumTilePaint = {
  param($context, $width, $height)
  $size = $width * 0.61
  Draw-Mark $context $typelleMark (($width - $size) / 2) (($height - $size) / 2) $size
}

Save-Asset $BrandRoot 'typelle-mark.png' 192 192 { param($c, $w) Draw-Mark $c $typelleMark 0 0 $w }
Save-Asset $BrandRoot 'plume-mark.png' 192 192 { param($c, $w) Draw-Mark $c $plumeMark 0 0 $w }
Save-Asset $AssetsRoot 'LockScreenLogo.png' 24 24 $squarePaint

$assets = @(
  @{ Name = 'Square44x44Logo'; Width = 44; Height = 44; Paint = $squarePaint }
  @{ Name = 'Square71x71Logo'; Width = 71; Height = 71; Paint = $squarePaint }
  @{ Name = 'Square150x150Logo'; Width = 150; Height = 150; Paint = $mediumTilePaint }
  @{ Name = 'Wide310x150Logo'; Width = 310; Height = 150; Paint = ${function:Draw-Lockup} }
  @{ Name = 'Square310x310Logo'; Width = 310; Height = 310; Paint = ${function:Draw-StackedLockup} }
  @{ Name = 'StoreLogo'; Width = 50; Height = 50; Paint = $squarePaint }
  @{ Name = 'SplashScreen'; Width = 620; Height = 300; Paint = ${function:Draw-Lockup} }
)
foreach ($asset in $assets) {
  foreach ($scale in 100, 125, 150, 200, 400) {
    $suffix = if ($scale -eq 100) { '' } else { ".scale-$scale" }
    $width = [Math]::Round($asset.Width * $scale / 100, [MidpointRounding]::AwayFromZero)
    $height = [Math]::Round($asset.Height * $scale / 100, [MidpointRounding]::AwayFromZero)
    Save-Asset $AssetsRoot ($asset.Name + $suffix + '.png') $width $height $asset.Paint
  }
}

foreach ($size in 16, 24, 32, 48, 256) {
  Save-Asset $AssetsRoot "Square44x44Logo.targetsize-$size.png" $size $size $squarePaint
  Save-Asset $AssetsRoot "Square44x44Logo.targetsize-${size}_altform-unplated.png" $size $size {
    param($context, $width, $height)
    $size = $width * 0.92
    Draw-Mark $context $shellMark (($width - $size) / 2) (($height - $size) / 2) $size
  }
  Save-Asset $AssetsRoot "Square44x44Logo.targetsize-${size}_altform-lightunplated.png" $size $size $squarePaint
}
