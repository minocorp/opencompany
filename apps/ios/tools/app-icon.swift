import AppKit
import CoreGraphics

let size = 1024.0
let output = CommandLine.arguments[1]
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let context = CGContext(data: nil, width: Int(size), height: Int(size), bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
context.translateBy(x: 0, y: size)
context.scaleBy(x: 1, y: -1)
context.setFillColor(CGColor(srgbRed: 0x18 / 255, green: 0x18 / 255, blue: 0x1b / 255, alpha: 1))
context.fill(CGRect(x: 0, y: 0, width: size, height: size))
let scale = size / 824 * 0.92
func point(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: 512 + (x - 512) * scale, y: 512 + (y - 512) * scale) }
context.setStrokeColor(CGColor(srgbRed: 0xfa / 255, green: 0xfa / 255, blue: 0xfa / 255, alpha: 1))
context.setLineWidth(72 * scale)
context.setLineCap(.round)
let ring = point(404, 512)
context.strokeEllipse(in: CGRect(x: ring.x - 150 * scale, y: ring.y - 150 * scale, width: 300 * scale, height: 300 * scale))
let center = point(752 - (150 * 150 - 108 * 108).squareRoot(), 512)
let start = atan2(-108.0, (150 * 150 - 108 * 108).squareRoot())
let path = CGMutablePath()
let steps = 240
for index in 0...steps {
    let angle = start - (2 * .pi - 2 * abs(start)) * Double(index) / Double(steps)
    let p = CGPoint(x: center.x + cos(angle) * 150 * scale, y: center.y + sin(angle) * 150 * scale)
    if index == 0 { path.move(to: p) } else { path.addLine(to: p) }
}
context.addPath(path)
context.strokePath()
let image = context.makeImage()!
let rep = NSBitmapImageRep(cgImage: image)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: output))
