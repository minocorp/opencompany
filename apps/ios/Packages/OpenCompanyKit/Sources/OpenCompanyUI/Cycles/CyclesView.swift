import Charts
import OpenCompanyKit
import SwiftUI
import UIKit

extension Cycle {
    var start: Date? { Format.calendarDay(startsOn) }
    var end: Date? { Format.calendarDay(endsOn) }

    var title: String { String(localized: "Cycle \(number)") }

    var range: String {
        guard let start, let end else { return "\(startsOn) – \(endsOn)" }
        let style = Date.FormatStyle.dateTime.month(.abbreviated).day()
        return "\(start.formatted(style)) – \(end.formatted(style))"
    }

    func daysLeft(now: Date = .now) -> Int? {
        guard let end else { return nil }
        let calendar = Calendar.current
        return calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: end).day.map { max(0, $0 + 1) }
    }
}

struct TeamCycles: View {
    var teamId: String
    @Environment(WorkspaceSession.self) private var session
    @State private var cycles = Live<[Cycle]>([])

    var body: some View {
        let today = Format.dayString(.now)
        let current = cycles.value.first { $0.phase(on: today) == .current }
        let upcoming = cycles.value.filter { $0.phase(on: today) == .upcoming }
        let past = cycles.value.filter { $0.phase(on: today) == .past }.reversed()
        List {
            Group {
                if let current {
                    Section {
                        NavigationLink(value: Route.cycle(current.id)) {
                            CycleSummary(cycle: current)
                        }
                    } header: {
                        GroupHeading("Current")
                    }
                }
                if !upcoming.isEmpty {
                    Section {
                        ForEach(upcoming) { cycle in
                            NavigationLink(value: Route.cycle(cycle.id)) { CycleRow(cycle: cycle, phase: .upcoming) }
                        }
                    } header: {
                        GroupHeading("Upcoming")
                    }
                }
                if !past.isEmpty {
                    Section {
                        ForEach(Array(past)) { cycle in
                            NavigationLink(value: Route.cycle(cycle.id)) { CycleRow(cycle: cycle, phase: .past) }
                        }
                    } header: {
                        GroupHeading("Past")
                    }
                }
            }
            .listRowBackground(Color.ocBackground)
            .listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if cycles.value.isEmpty {
                ContentUnavailableView("No cycles yet", systemImage: "arrow.triangle.2.circlepath", description: Text("Cycles appear once the team starts its first one."))
            }
        }
        .onAppear {
            let scope = session.id
            let teamId = teamId
            cycles.observe(session.store) { db in try db.fetch(Cycle.self, in: scope, .parent(teamId)) }
        }
        .task(id: session.generation) { try? await session.loadCycles(teamId) }
    }
}

struct CycleSummary: View {
    var cycle: Cycle

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(cycle.title).font(.headline).foregroundStyle(Color.ocForeground)
                    Text(cycle.range).font(.subheadline).foregroundStyle(Color.ocMutedForeground)
                    if let days = cycle.daysLeft(), cycle.closedAt == nil {
                        Text(days == 1 ? String(localized: "1 day left") : String(localized: "\(days) days left"))
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(days <= 2 ? Color.ocWarning : Color.ocMutedForeground)
                    }
                }
                Spacer()
                ZStack {
                    ProgressRing(progress: cycle.progress, size: 48)
                    Text(cycle.progress, format: .percent.precision(.fractionLength(0)))
                        .font(.caption2.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Color.ocForeground)
                }
                .accessibilityElement()
                .accessibilityLabel("Completed")
                .accessibilityValue(Text(cycle.progress, format: .percent.precision(.fractionLength(0))))
            }
            HStack(spacing: 18) {
                CycleCount(label: "Scope", value: cycle.scope)
                CycleCount(label: "Started", value: cycle.started)
                CycleCount(label: "Completed", value: cycle.completed)
            }
        }
        .padding(.vertical, 6)
    }
}

private struct CycleCount: View {
    var label: LocalizedStringKey
    var value: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(value, format: .number).font(.title3.weight(.semibold).monospacedDigit()).foregroundStyle(Color.ocForeground)
            Text(label).font(.caption).foregroundStyle(Color.ocMutedForeground)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct CycleRow: View {
    var cycle: Cycle
    var phase: Cycle.Phase

    var body: some View {
        HStack(spacing: 12) {
            ProgressRing(progress: cycle.progress, size: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(cycle.title).foregroundStyle(Color.ocForeground)
                Text(cycle.range).font(.footnote).foregroundStyle(Color.ocMutedForeground)
            }
            Spacer()
            if phase == .past {
                Text(cycle.progress, format: .percent.precision(.fractionLength(0)))
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(Color.ocMutedForeground)
            } else {
                Text("\(cycle.scope) issues")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(Color.ocMutedForeground)
            }
        }
    }
}

struct CycleView: View {
    var cycleId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @State private var data = Live(CycleData())

    struct CycleData: Equatable, Sendable {
        var cycle: Cycle?
        var issues: [Issue] = []
    }

    var body: some View {
        List {
            if let cycle = data.value.cycle {
                Section {
                    VStack(alignment: .leading, spacing: 20) {
                        CycleSummary(cycle: cycle)
                        BurnupChart(cycle: cycle)
                    }
                    .padding(.bottom, 8)
                }
                .listRowBackground(Color.ocBackground)
                .listRowSeparator(.hidden)
                IssueSections(issues: data.value.issues, showAssignee: true)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if data.value.cycle == nil { ProgressView() }
        }
        .navigationTitle(data.value.cycle?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            let scope = session.id
            let cycleId = cycleId
            data.observe(session.store) { db in
                guard let cycle = try db.fetchOne(Cycle.self, key: cycleId, in: scope) else { return CycleData() }
                let issues = try db.fetch(Issue.self, in: scope, .parent(cycle.teamId)).filter { $0.cycleId == cycleId }
                return CycleData(cycle: cycle, issues: issues)
            }
        }
        .task(id: session.generation) {
            guard let teamId = data.value.cycle?.teamId else { return }
            try? await session.loadIssues(IssueQuery(teamId: teamId, cycleId: cycleId))
        }
        .onChange(of: data.value.cycle?.teamId) { _, teamId in
            guard let teamId else { return }
            Task {
                try? await session.loadCycles(teamId)
                try? await session.loadIssues(IssueQuery(teamId: teamId, cycleId: cycleId))
            }
        }
    }
}

private enum BurnupMetric: String, CaseIterable, Identifiable {
    case scope, started, completed

    var id: Self { self }

    var label: String {
        switch self {
        case .scope: String(localized: "Scope")
        case .started: String(localized: "Started")
        case .completed: String(localized: "Completed")
        }
    }

    var color: Color {
        switch self {
        case .scope: .ocMutedForeground
        case .started: .chartStarted
        case .completed: .chartCompleted
        }
    }

    var dash: [CGFloat] { self == .scope ? [5, 4] : [] }

    func value(_ point: Cycle.Point) -> Int {
        switch self {
        case .scope: point.scope
        case .started: point.started
        case .completed: point.completed
        }
    }
}

private extension Color {
    static let chartStarted = Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: 0xE76624) : UIColor(rgb: 0xF47230) })
    static let chartCompleted = Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: 0x338CED) : UIColor(rgb: 0x257DE0) })
}

private extension UIColor {
    convenience init(rgb: Int) {
        self.init(red: CGFloat((rgb >> 16) & 0xFF) / 255, green: CGFloat((rgb >> 8) & 0xFF) / 255, blue: CGFloat(rgb & 0xFF) / 255, alpha: 1)
    }
}

private struct BurnupChart: View {
    var cycle: Cycle
    @State private var selected: Date?

    private struct Sample: Identifiable {
        var date: Date
        var point: Cycle.Point
        var id: Date { date }
    }

    var body: some View {
        let samples = cycle.history.compactMap { point in Format.calendarDay(point.date).map { Sample(date: $0, point: point) } }
        let shown = focus(in: samples)
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("Progress").font(.headline)
                Spacer()
                if let shown {
                    Text(Format.day(shown.date))
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                }
            }
            HStack(spacing: 16) {
                ForEach(BurnupMetric.allCases) { metric in
                    HStack(spacing: 6) {
                        Capsule()
                            .stroke(metric.color, style: StrokeStyle(lineWidth: 2, dash: metric.dash))
                            .frame(width: 16, height: 2)
                        Text(metric.label).font(.footnote).foregroundStyle(Color.ocMutedForeground)
                        if let shown {
                            Text(metric.value(shown.point), format: .number)
                                .font(.footnote.weight(.semibold).monospacedDigit())
                                .foregroundStyle(Color.ocForeground)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            if samples.isEmpty {
                Text("The chart fills in as the cycle runs.")
                    .font(.footnote)
                    .foregroundStyle(Color.ocMutedForeground)
                    .frame(maxWidth: .infinity, minHeight: 120)
            } else {
                chart(samples, shown: shown)
            }
        }
    }

    private func chart(_ samples: [Sample], shown: Sample?) -> some View {
        Chart {
            ForEach(BurnupMetric.allCases) { metric in
                ForEach(samples) { sample in
                    LineMark(
                        x: .value("Day", sample.date, unit: .day),
                        y: .value("Issues", metric.value(sample.point)),
                        series: .value("Metric", metric.label)
                    )
                    .foregroundStyle(metric.color)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round, dash: metric.dash))
                }
            }
            if let shown {
                if selected != nil {
                    RuleMark(x: .value("Day", shown.date, unit: .day))
                        .foregroundStyle(Color.ocBorder)
                        .lineStyle(StrokeStyle(lineWidth: 1))
                }
                ForEach(BurnupMetric.allCases) { metric in
                    PointMark(x: .value("Day", shown.date, unit: .day), y: .value("Issues", metric.value(shown.point)))
                        .symbol {
                            Circle()
                                .fill(metric.color)
                                .stroke(Color.ocBackground, lineWidth: 2)
                                .frame(width: 10, height: 10)
                        }
                }
            }
        }
        .chartXScale(domain: domain(samples))
        .chartXSelection(value: $selected)
        .chartLegend(.hidden)
        .chartYAxis {
            AxisMarks(position: .leading) { _ in
                AxisGridLine().foregroundStyle(Color.ocBorder.opacity(0.7))
                AxisValueLabel().foregroundStyle(Color.ocMutedForeground)
            }
        }
        .chartXAxis {
            AxisMarks(values: .automatic(desiredCount: 4)) { _ in
                AxisValueLabel(format: .dateTime.month(.abbreviated).day()).foregroundStyle(Color.ocMutedForeground)
            }
        }
        .frame(height: 200)
        .accessibilityLabel("Cycle progress")
    }

    private func domain(_ samples: [Sample]) -> ClosedRange<Date> {
        let first = cycle.start ?? samples.first?.date ?? .now
        let last = max(cycle.end ?? first, samples.last?.date ?? first)
        return first...max(last, first.addingTimeInterval(86_400))
    }

    private func focus(in samples: [Sample]) -> Sample? {
        guard let selected else { return samples.last }
        return samples.min { abs($0.date.timeIntervalSince(selected)) < abs($1.date.timeIntervalSince(selected)) }
    }
}
