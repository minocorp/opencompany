import SwiftUI

struct BrandMark: View {
    var size: CGFloat = 88

    var body: some View {
        Canvas { context, canvas in
            let unit = canvas.width / 824
            func point(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: (x - 100) * unit, y: (y - 100) * unit) }
            let stroke = StrokeStyle(lineWidth: 72 * unit, lineCap: .round)
            let ring = point(404, 512)
            context.stroke(Path(ellipseIn: CGRect(x: ring.x - 150 * unit, y: ring.y - 150 * unit, width: 300 * unit, height: 300 * unit)), with: .color(.white), style: stroke)
            let offset = (150.0 * 150 - 108 * 108).squareRoot()
            var arc = Path()
            arc.addArc(
                center: point(752 - offset, 512),
                radius: 150 * unit,
                startAngle: .radians(atan2(-108, offset)),
                endAngle: .radians(atan2(108, offset)),
                clockwise: true
            )
            context.stroke(arc, with: .color(.white), style: stroke)
        }
        .frame(width: size, height: size)
        .background(Color(red: 0x18 / 255, green: 0x18 / 255, blue: 0x1B / 255), in: .rect(cornerRadius: size * 0.225, style: .continuous))
        .accessibilityHidden(true)
    }
}
