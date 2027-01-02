#Requires -Version 7.0
<#
.SYNOPSIS
  按 docs/ui-spec.md §3.2 的配方重绘 Noah 应用图标，产出指定尺寸的 PNG。

.DESCRIPTION
  1024×1024 母版一次绘制，再按目标尺寸高质量降采样：
    - 卡面：824×824（80.5%）居中，圆角 185，`#1e1e1e` 底 + 白 22% 内描边 + 白 14% 外描边
    - 字形：Segoe UI Bold 的 `N` 取字体路径，垂直渐变 `#ffffff → #98a3b4`，外加 systemBlue 20% 细描边
    - 底部光条：212×20 圆角条，水平渐变 白 82% → `#0a84ff` 37%
  几何比例取自 public/icon-128.png 的实测包围盒（字形 44% 宽 / 49% 高、光条 212×20 距卡底 120），
  与 ui-spec 的文字描述一致（"字形占卡面约 56% 宽" 是包含字面留白的旧写法，实测墨迹宽 44%）。

  用途：商店提审的扩展徽标（Edge Add-ons 建议 300×300、最小 128×128；AMO 用 128）。
  不打进扩展包，只作为提审素材落 docs/store/brand/。

.PARAMETER Size
  目标边长（像素），可传多个，逗号分隔。

.PARAMETER OutDir
  输出目录，文件名固定为 icon-<size>.png。
#>
[CmdletBinding()]
param(
  [int[]] $Size = @(300),
  [string] $OutDir = 'docs/store/brand'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Master = 1024
$CardSize = 824
$CardInset = ($Master - $CardSize) / 2      # 100
$CardRadius = 185
$GlyphBoxW = 364                             # 44.2% of 824
$GlyphBoxH = 404                             # 49.0% of 824
$GlyphCenterY = 468                          # 卡面中心 512 上移 44
$BarW = 212
$BarH = 20
$BarTop = 784
$BarRadius = 10

function New-RoundedPath([single] $x, [single] $y, [single] $w, [single] $h, [single] $r) {
  $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# ---- 母版 ----
$canvas = [System.Drawing.Bitmap]::new($Master, $Master, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::Transparent)

$card = New-RoundedPath $CardInset $CardInset $CardSize $CardSize $CardRadius

# 卡面底色
$fill = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 30, 30, 30))
$g.FillPath($fill, $card)
$fill.Dispose()

# 外描边（白 14%，画在卡面外侧）
$outerPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(36, 255, 255, 255), 4)
$outerPen.Alignment = [System.Drawing.Drawing2D.PenAlignment]::Outset
$g.DrawPath($outerPen, $card)
$outerPen.Dispose()

# 内描边（白 22%，贴卡面内侧）
$innerPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(56, 255, 255, 255), 8)
$innerPen.Alignment = [System.Drawing.Drawing2D.PenAlignment]::Inset
$g.DrawPath($innerPen, $card)
$innerPen.Dispose()

# ---- 字形 N ----
$font = [System.Drawing.Font]::new('Segoe UI', 400, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$raw = [System.Drawing.Drawing2D.GraphicsPath]::new()
$raw.AddString('N', $font.FontFamily, [int]$font.Style, $font.Size, [System.Drawing.PointF]::new(0, 0),
  [System.Drawing.StringFormat]::GenericTypographic)
$font.Dispose()

$b = $raw.GetBounds()
$scale = [math]::Min($GlyphBoxW / $b.Width, $GlyphBoxH / $b.Height)
$glyph = [System.Drawing.Drawing2D.GraphicsPath]::new()
$glyph.AddPath($raw, $false)
$raw.Dispose()

# 先归零到原点再等比缩放，最后按「墨迹包围盒中心」对齐到目标中心（避免字体留白把图形推偏）
$m = [System.Drawing.Drawing2D.Matrix]::new()
$m.Translate(-$b.X, -$b.Y)
$m.Scale($scale, $scale)
$glyph.Transform($m)
$m.Dispose()

$gb = $glyph.GetBounds()
$m2 = [System.Drawing.Drawing2D.Matrix]::new()
$m2.Translate(($Master / 2) - ($gb.X + $gb.Width / 2), $GlyphCenterY - ($gb.Y + $gb.Height / 2))
$glyph.Transform($m2)
$m2.Dispose()

$gb = $glyph.GetBounds()
$brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
  [System.Drawing.PointF]::new($gb.Left, $gb.Top),
  [System.Drawing.PointF]::new($gb.Left, $gb.Bottom),
  [System.Drawing.Color]::FromArgb(255, 255, 255, 255),
  [System.Drawing.Color]::FromArgb(255, 152, 163, 180))
$g.FillPath($brush, $glyph)
$brush.Dispose()

$glyphPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(51, 10, 132, 255), 3)
$glyphPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$g.DrawPath($glyphPen, $glyph)
$glyphPen.Dispose()
$glyph.Dispose()

# ---- 底部光条 ----
$bar = New-RoundedPath (($Master - $BarW) / 2) $BarTop $BarW $BarH $BarRadius
$barBrush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
  [System.Drawing.PointF]::new(($Master - $BarW) / 2, $BarTop),
  [System.Drawing.PointF]::new(($Master + $BarW) / 2, $BarTop),
  [System.Drawing.Color]::FromArgb(209, 255, 255, 255),
  [System.Drawing.Color]::FromArgb(94, 10, 132, 255))
$g.FillPath($barBrush, $bar)
$barBrush.Dispose()
$bar.Dispose()
$g.Dispose()

# ---- 降采样输出 ----
if (-not (Test-Path -LiteralPath $OutDir)) {
  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
}
$resolved = (Resolve-Path -LiteralPath $OutDir).Path
foreach ($s in $Size) {
  $out = [System.Drawing.Bitmap]::new($s, $s, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $og = [System.Drawing.Graphics]::FromImage($out)
  $og.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $og.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $og.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $og.Clear([System.Drawing.Color]::Transparent)
  $og.DrawImage($canvas, 0, 0, $s, $s)
  $og.Dispose()
  $path = Join-Path $resolved "icon-$s.png"
  $out.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $out.Dispose()
  Write-Output "wrote $path"
}
$canvas.Dispose()
