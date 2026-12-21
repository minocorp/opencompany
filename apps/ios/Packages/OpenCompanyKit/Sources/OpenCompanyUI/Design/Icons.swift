import OpenCompanyKit
import SwiftUI

struct StatusIcon: View {
    var status: IssueStatus?
    var size: CGFloat = 18

    var body: some View {
        Image(systemName: Self.symbol(status?.category ?? .unknown))
            .font(.system(size: size * 0.86, weight: .semibold))
            .foregroundStyle(status.map { Color(hex: $0.color) } ?? .ocMutedForeground)
            .frame(width: size, height: size)
            .accessibilityLabel(status?.name ?? String(localized: "Status"))
    }

    static func symbol(_ category: StatusCategory) -> String {
        switch category {
        case .backlog: "circle.dashed"
        case .unstarted: "circle"
        case .started: "circle.inset.filled"
        case .completed: "checkmark.circle.fill"
        case .canceled: "xmark.circle.fill"
        case .unknown: "circle"
        }
    }
}

struct PriorityIcon: View {
    var priority: Priority
    var size: CGFloat = 16

    var body: some View {
        Canvas { context, canvas in
            let unit = canvas.width / 16
            switch priority {
            case .urgent:
                var octagon = Path()
                let points: [CGPoint] = [(5, 1), (11, 1), (15, 5), (15, 11), (11, 15), (5, 15), (1, 11), (1, 5)].map { CGPoint(x: $0.0 * unit, y: $0.1 * unit) }
                octagon.addLines(points)
                octagon.closeSubpath()
                context.fill(octagon, with: .color(.ocDestructive))
                let mark = Path(roundedRect: CGRect(x: 7.1 * unit, y: 4 * unit, width: 1.8 * unit, height: 5.2 * unit), cornerRadius: 0.9 * unit)
                context.fill(mark, with: .color(.white))
                context.fill(Path(ellipseIn: CGRect(x: 7.05 * unit, y: 10.4 * unit, width: 1.9 * unit, height: 1.9 * unit)), with: .color(.white))
            case .none:
                for index in 0..<3 {
                    let bar = Path(roundedRect: CGRect(x: (2 + Double(index) * 4.5) * unit, y: 7.25 * unit, width: 3 * unit, height: 1.5 * unit), cornerRadius: 0.5 * unit)
                    context.fill(bar, with: .color(.ocMutedForeground.opacity(0.7)))
                }
            default:
                let heights: [Double] = [4, 7, 10]
                for index in 0..<3 {
                    let height = heights[index]
                    let rect = CGRect(x: (2 + Double(index) * 4.5) * unit, y: (13 - height) * unit, width: 3 * unit, height: height * unit)
                    let filled = index < 5 - priority.rawValue
                    context.fill(Path(roundedRect: rect, cornerRadius: 0.75 * unit), with: .color(filled ? .ocForeground.opacity(0.8) : .ocMutedForeground.opacity(0.35)))
                }
            }
        }
        .frame(width: size, height: size)
        .accessibilityLabel(priority.label)
    }
}

struct ProjectIcon: View {
    var status: ProjectStatus
    var size: CGFloat = 18

    var body: some View {
        Canvas { context, canvas in
            let unit = canvas.width / 16
            func point(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x * unit, y: y * unit) }
            var hexagon = Path()
            hexagon.addLines([point(8, 1.5), point(13.6, 4.75), point(13.6, 11.25), point(8, 14.5), point(2.4, 11.25), point(2.4, 4.75)])
            hexagon.closeSubpath()
            let color = Self.color(status)
            context.stroke(
                hexagon,
                with: .color(color),
                style: StrokeStyle(lineWidth: 1.5 * unit, lineJoin: .round, dash: status == .planned ? [2 * unit, 2 * unit] : [])
            )
            switch status {
            case .completed:
                var inner = Path()
                inner.addLines([point(8, 4.5), point(10.9, 6.15), point(10.9, 9.85), point(8, 11.5), point(5.1, 9.85), point(5.1, 6.15)])
                inner.closeSubpath()
                context.fill(inner, with: .color(color))
            case .started, .paused:
                var half = Path()
                half.addLines([point(8, 4.5), point(8, 11.5), point(5.1, 9.85), point(5.1, 6.15)])
                half.closeSubpath()
                context.fill(half, with: .color(color))
            case .canceled:
                var cross = Path()
                cross.move(to: point(6, 6))
                cross.addLine(to: point(10, 10))
                cross.move(to: point(10, 6))
                cross.addLine(to: point(6, 10))
                context.stroke(cross, with: .color(color), style: StrokeStyle(lineWidth: 1.5 * unit, lineCap: .round))
            default:
                break
            }
        }
        .frame(width: size, height: size)
        .accessibilityLabel(status.label)
    }

    static func color(_ status: ProjectStatus) -> Color {
        switch status {
        case .planned: .ocStatusTodo
        case .started: .ocStatusProgress
        case .paused: .ocStatusPaused
        case .completed: .ocStatusDone
        case .canceled, .unknown: .ocStatusCanceled
        }
    }
}

struct LabelDot: View {
    var color: String
    var size: CGFloat = 9

    var body: some View {
        Circle().fill(Color(hex: color)).frame(width: size, height: size)
    }
}

struct ProgressRing: View {
    var progress: Double
    var size: CGFloat = 18

    var body: some View {
        ZStack {
            Circle().stroke(Color.ocMuted, lineWidth: 2.5)
            Circle()
                .trim(from: 0, to: max(0.001, progress))
                .stroke(progress >= 1 ? Color.ocStatusDone : Color.ocStatusProgress, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: size, height: size)
    }
}
