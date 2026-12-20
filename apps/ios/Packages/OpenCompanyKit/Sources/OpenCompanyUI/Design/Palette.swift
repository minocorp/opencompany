import SwiftUI

extension Color {
    public static let ocBackground = token("background")
    public static let ocForeground = token("foreground")
    public static let ocCard = token("card")
    public static let ocPopover = token("popover")
    public static let ocPrimary = token("primary")
    public static let ocPrimaryForeground = token("primary-foreground")
    public static let ocSecondary = token("secondary")
    public static let ocMuted = token("muted")
    public static let ocMutedForeground = token("muted-foreground")
    public static let ocAccent = token("accent")
    public static let ocBorder = token("border")
    public static let ocField = token("field")
    public static let ocDestructive = token("destructive")
    public static let ocSuccess = token("success")
    public static let ocWarning = token("warning")
    public static let ocInfo = token("info")
    public static let ocHighlight = token("highlight")
    public static let ocSidebar = token("sidebar")
    public static let ocStatusTodo = token("status-todo")
    public static let ocStatusProgress = token("status-progress")
    public static let ocStatusPaused = token("status-paused")
    public static let ocStatusDone = token("status-done")
    public static let ocStatusCanceled = token("status-canceled")

    private static func token(_ name: String) -> Color {
        Color(name, bundle: .module)
    }

    init(oklch lightness: Double, _ chroma: Double, _ hue: Double) {
        let angle = hue * .pi / 180
        let a = chroma * cos(angle)
        let b = chroma * sin(angle)
        let l = pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3)
        let m = pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3)
        let s = pow(lightness - 0.0894841775 * a - 1.2914855480 * b, 3)
        self.init(
            .sRGBLinear,
            red: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            green: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            blue: -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
        )
    }

    init(hex: String, fallback: Color = .ocMutedForeground) {
        var text = hex.trimmingCharacters(in: .whitespaces)
        if text.hasPrefix("#") { text.removeFirst() }
        if text.count == 3 { text = text.map { "\($0)\($0)" }.joined() }
        guard text.count == 6, let value = UInt32(text, radix: 16) else {
            self = fallback
            return
        }
        self.init(
            .sRGB,
            red: Double((value >> 16) & 0xFF) / 255,
            green: Double((value >> 8) & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255
        )
    }
}

enum Seed {
    private static let hues: [Double] = [25, 60, 95, 150, 185, 220, 250, 280, 310, 345]

    static func hash(_ seed: String) -> UInt32 {
        var value: UInt32 = 2_166_136_261
        for unit in seed.utf16 {
            value ^= UInt32(unit)
            value = value &* 16_777_619
        }
        return value
    }

    static func gradient(_ seed: String) -> LinearGradient {
        let value = hash(seed)
        let from = hues[Int(value % 10)]
        let to = from + 10 + Double((value >> 8) % 20)
        let angle = 90 + Double((value >> 16) % 4) * 45
        let radians = (angle - 90) * .pi / 180
        let dx = cos(radians) / 2
        let dy = sin(radians) / 2
        return LinearGradient(
            colors: [Color(oklch: 0.8, 0.07, from), Color(oklch: 0.66, 0.1, to)],
            startPoint: UnitPoint(x: 0.5 - dx, y: 0.5 - dy),
            endPoint: UnitPoint(x: 0.5 + dx, y: 0.5 + dy)
        )
    }
}
