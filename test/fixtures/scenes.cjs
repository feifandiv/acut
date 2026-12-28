const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { ffmpeg } = require('../../engine/media.cjs')

// 原创测试图：只用色块、圆和山脊，不加载外部图片或字体。两版太阳位置不同，便于核对换片。
module.exports = function scene(home, variant = 'dawn') {
  const dusk = variant === 'dusk'
  const file = path.join(home, dusk ? 'dusk.jpg' : 'dawn.jpg')
  const width = 960,
    height = 540,
    sunX = dusk ? 690 : 270
  const pixels = Buffer.alloc(width * height * 3)
  for (let x = 0; x < width; x++) {
    const ridge = 290 + 50 * Math.sin(x / 80) + 15 * Math.cos(x / 27)
    const foreground = 393 + 48 * Math.cos(x / 96)
    for (let y = 0; y < height; y++) {
      let color = dusk ? 0x604378 : 0xffb980
      if ((x - sunX) ** 2 + (y - 180) ** 2 < 82 ** 2) color = 0xffefbf
      if (y > ridge) color = dusk ? 0x453967 : 0x548d94
      if (y > foreground) color = dusk ? 0x211e40 : 0x1b4559
      pixels.writeUIntBE(color, (y * width + x) * 3, 3)
    }
  }
  execFileSync(
    ffmpeg,
    [
      '-v',
      'error',
      '-n',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-s',
      `${width}x${height}`,
      '-i',
      'pipe:0',
      '-frames:v',
      '1',
      '-update',
      '1',
      file,
    ],
    { input: pixels },
  )
  return file
}
