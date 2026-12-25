// Draws the app icon: three panels in the units' colours, joined by a cable. Usage: icon <out.png>
import Cocoa
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let g = NSGraphicsContext.current!.cgContext
func rgb(_ h: Int, _ a: CGFloat = 1) -> CGColor { CGColor(red: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: a) }
let box = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 185, cornerHeight: 185, transform: nil)
g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -12), blur: 28, color: rgb(0, 0.35)); g.addPath(box); g.setFillColor(rgb(0xCD3527)); g.fillPath(); g.restoreGState()
g.saveGState(); g.addPath(box); g.clip()
for (n, c) in [(0x7A2937, 0x4F1721), (0xDC4A39, 0xB82B1F), (0xFAC94F, 0xE9A41F)].enumerated() {
    let r = CGRect(x: 100 + 274.7 * Double(n), y: 100, width: 275.5, height: 824)
    g.saveGState(); g.clip(to: r)
    g.drawLinearGradient(CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [rgb(c.0), rgb(c.1)] as CFArray, locations: [0, 1])!, start: CGPoint(x: r.minX, y: 924), end: CGPoint(x: r.maxX, y: 100), options: [])
    g.restoreGState()
    if n > 0 { g.setFillColor(rgb(0, 0.35)); g.fill(CGRect(x: r.minX - 3, y: 100, width: 6, height: 824)) }
}
func dot(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ c: CGColor) { g.setFillColor(c); g.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)) }
func jack(_ x: CGFloat, _ y: CGFloat) { dot(x + 8, y - 14, 78, rgb(0x240900, 0.35)); dot(x, y, 76, rgb(0x1F1E1C)); dot(x, y, 42, rgb(0x35332F)); dot(x, y, 30, rgb(0x050505)) }
jack(237, 690); jack(512, 690); jack(787, 690)
for (x, y) in [(237.0, 690.0), (787.0, 690.0)] { dot(x, y, 58, rgb(0xEF8D1D)); dot(x, y, 38, rgb(0x191817)) }
func cable(_ dx: CGFloat, _ dy: CGFloat, _ w: CGFloat, _ c: CGColor) {
    g.setStrokeColor(c); g.setLineWidth(w); g.setLineCap(.round); g.move(to: CGPoint(x: 237 + dx, y: 690 + dy)); g.addCurve(to: CGPoint(x: 787 + dx, y: 690 + dy), control1: CGPoint(x: 260 + dx, y: 90 + dy), control2: CGPoint(x: 764 + dx, y: 90 + dy)); g.strokePath()
}
cable(16, -26, 52, rgb(0x240900, 0.3)); cable(0, 0, 50, rgb(0xF4F0E6)); cable(-7, 8, 9, rgb(0xFFFFFF, 0.9))
g.restoreGState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
