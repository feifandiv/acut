import AppKit
let folder = URL(fileURLWithPath: CommandLine.arguments[1])
for n in [16,32,128,256,512] {
 for scale in [1,2] {
  let size = n*scale
  let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
  let ctx = NSGraphicsContext.current!.cgContext
  let s = CGFloat(size)/1024
  ctx.scaleBy(x:s,y:s)
  NSColor(red:0.094,green:0.094,blue:0.090,alpha:1).setFill()
  NSBezierPath(roundedRect:NSRect(x:85,y:85,width:854,height:854),xRadius:192,yRadius:192).fill()
  ctx.translateBy(x:176,y:848)
  ctx.scaleBy(x:21,y:-21)
  ctx.setFillColor(NSColor(red:1,green:137/255,blue:91/255,alpha:1).cgColor)
  for poly: [CGPoint] in [
   [.init(x:1,y:28),.init(x:14,y:4),.init(x:20,y:4),.init(x:7,y:28)],
   [.init(x:12,y:28),.init(x:21,y:11),.init(x:31,y:28),.init(x:24,y:28),.init(x:21,y:22),.init(x:18,y:28)]
  ] {ctx.addLines(between: poly);ctx.closePath();ctx.fillPath()}
  NSGraphicsContext.restoreGraphicsState()
  let name = "icon_\(n)x\(n)"+(scale==2 ? "@2x":"")+".png"
  try bitmap.representation(using:.png, properties:[:])!.write(to:folder.appendingPathComponent(name))
 }
}
