import OpenCompanyKit
import SwiftUI

struct IssueDraft: Equatable {
    var teamId: String?
    var statusId: String?
    var priority = Priority.none
    var assigneeId: String?
    var labelIds: [String] = []
    var projectId: String?
    var dueDate: String?
    var cycleId: String?
}

struct PropertyChips: View {
    var draft: IssueDraft
    var showsPlaceholders: Bool
    var cycles: [Cycle] = []
    var change: (IssueChange, IssueDraft) -> Void
    @Environment(Directory.self) private var directory
    @State private var pickingDate = false

    var body: some View {
        let team = directory.team(draft.teamId)
        FlowLayout(spacing: 8) {
            if let team {
                Menu {
                    Picker("Status", selection: Binding { draft.statusId ?? "" } set: { id in update(IssueChange().status(id)) { $0.statusId = id } }) {
                        ForEach(team.sortedStatuses) { status in
                            Label(status.name, systemImage: StatusIcon.symbol(status.category)).tag(status.id)
                        }
                    }
                } label: {
                    let status = draft.statusId.flatMap { team.status($0) }
                    Chip(title: status?.name ?? String(localized: "Status")) { StatusIcon(status: status, size: 18) }
                }
                .accessibilityLabel("Status")
            }
            Menu {
                Picker("Priority", selection: Binding { draft.priority } set: { value in update(IssueChange().priority(value)) { $0.priority = value } }) {
                    ForEach(Priority.menuOrder) { priority in
                        Label(priority.label, systemImage: Self.prioritySymbol(priority)).tag(priority)
                    }
                }
            } label: {
                Chip(title: draft.priority == .none ? String(localized: "Priority") : draft.priority.label, placeholder: draft.priority == .none) {
                    PriorityIcon(priority: draft.priority)
                }
            }
            .accessibilityLabel("Priority")
            Menu {
                Picker("Assignee", selection: Binding { draft.assigneeId ?? "" } set: { id in
                    let value = id.isEmpty ? nil : id
                    update(IssueChange().assignee(value)) { $0.assigneeId = value }
                }) {
                    Label("No assignee", systemImage: "person.crop.circle.badge.xmark").tag("")
                    ForEach(directory.people) { member in
                        Text(member.name).tag(member.userId)
                    }
                }
            } label: {
                if let assignee = draft.assigneeId {
                    Chip(title: directory.name(assignee)) { Avatar(member: directory.member(assignee), userId: assignee, size: 20) }
                } else {
                    Chip(title: String(localized: "Assignee"), placeholder: true) { Image(systemName: "person.crop.circle").font(.system(size: 17)) }
                }
            }
            .accessibilityLabel("Assignee")
            if !draft.labelIds.isEmpty || showsPlaceholders {
                Menu {
                    ForEach(directory.labels) { label in
                        Toggle(isOn: Binding {
                            draft.labelIds.contains(label.id)
                        } set: { on in
                            let ids = on ? draft.labelIds + [label.id] : draft.labelIds.filter { $0 != label.id }
                            update(IssueChange().labels(ids)) { $0.labelIds = ids }
                        }) {
                            Text(label.name)
                        }
                    }
                } label: {
                    if draft.labelIds.isEmpty {
                        Chip(title: String(localized: "Labels"), placeholder: true) { Image(systemName: "tag").font(.system(size: 15)) }
                    } else {
                        HStack(spacing: 8) {
                            ForEach(draft.labelIds.compactMap(directory.label)) { label in
                                Chip(title: label.name) { LabelDot(color: label.color) }
                            }
                        }
                    }
                }
                .accessibilityLabel("Labels")
            }
            if draft.projectId != nil || showsPlaceholders {
                Menu {
                    Picker("Project", selection: Binding { draft.projectId ?? "" } set: { id in
                        let value = id.isEmpty ? nil : id
                        update(IssueChange().project(value)) { $0.projectId = value }
                    }) {
                        Text("No project").tag("")
                        ForEach(directory.projects.filter { $0.status != .canceled && $0.status != .completed || $0.id == draft.projectId }) { project in
                            Text(project.name).tag(project.id)
                        }
                    }
                } label: {
                    if let project = directory.project(draft.projectId) {
                        Chip(title: project.name) { ProjectIcon(status: project.status, size: 18) }
                    } else {
                        Chip(title: String(localized: "Project"), placeholder: true) { Image(systemName: "hexagon").font(.system(size: 15)) }
                    }
                }
                .accessibilityLabel("Project")
            }
            if team?.usesCycles == true, draft.cycleId != nil || showsPlaceholders {
                let choices = cycleChoices
                Menu {
                    Picker("Cycle", selection: Binding { draft.cycleId ?? "" } set: { id in
                        let value = id.isEmpty ? nil : id
                        update(IssueChange().cycle(value)) { $0.cycleId = value }
                    }) {
                        Text("No cycle").tag("")
                        ForEach(choices) { cycle in
                            Text("\(cycle.title) · \(cycle.range)").tag(cycle.id)
                        }
                    }
                } label: {
                    if let cycle = cycles.first(where: { $0.id == draft.cycleId }) {
                        Chip(title: cycle.title) { Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 14)) }
                    } else if draft.cycleId != nil {
                        Chip(title: String(localized: "Cycle")) { Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 14)) }
                    } else {
                        Chip(title: String(localized: "Cycle"), placeholder: true) { Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 14)) }
                    }
                }
                .accessibilityLabel("Cycle")
            }
            if draft.dueDate != nil || showsPlaceholders {
                Button {
                    pickingDate = true
                } label: {
                    if let due = Format.due(draft.dueDate) {
                        Chip(title: due.label, tint: due.soon ? .ocWarning : nil) { Image(systemName: "calendar").font(.system(size: 15)) }
                    } else {
                        Chip(title: String(localized: "Due date"), placeholder: true) { Image(systemName: "calendar").font(.system(size: 15)) }
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Due date")
            }
        }
        .sheet(isPresented: $pickingDate) {
            DueDateSheet(day: draft.dueDate) { day in
                update(IssueChange().dueDate(day)) { $0.dueDate = day }
            }
            .presentationDetents([.medium, .large])
        }
    }

    private var cycleChoices: [Cycle] {
        let today = Format.dayString(.now)
        let current = cycles.first { $0.phase(on: today) == .current }
        let next = cycles.first { $0.phase(on: today) == .upcoming }
        let assigned = cycles.first { $0.id == draft.cycleId }
        var seen = Set<String>()
        return [current, next, assigned].compactMap { $0 }.filter { seen.insert($0.id).inserted }
    }

    private func update(_ change: IssueChange, _ apply: (inout IssueDraft) -> Void) {
        var next = draft
        apply(&next)
        guard next != draft else { return }
        self.change(change, next)
    }

    static func prioritySymbol(_ priority: Priority) -> String {
        switch priority {
        case .urgent: "exclamationmark.octagon.fill"
        case .high: "cellularbars"
        case .medium: "chart.bar.fill"
        case .low: "chart.bar"
        case .none: "minus"
        }
    }
}

private struct DueDateSheet: View {
    var day: String?
    var choose: (String?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var date = Date.now

    var body: some View {
        NavigationStack {
            DatePicker("Due date", selection: $date, displayedComponents: .date)
                .datePickerStyle(.graphical)
                .padding(.horizontal)
                .navigationTitle("Due date")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        if day != nil {
                            Button("Clear", role: .destructive) {
                                choose(nil)
                                dismiss()
                            }
                        } else {
                            Button("Cancel", systemImage: "xmark") { dismiss() }
                        }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done", systemImage: "checkmark") {
                            choose(Format.dayString(date))
                            dismiss()
                        }
                    }
                }
        }
        .onAppear {
            if let day, let parsed = Format.calendarDay(day) { date = parsed }
        }
    }
}
