import OpenCompanyKit
import SwiftUI

struct ChoiceOption: Hashable {
    var value: String
    var label: String
}

enum ChoiceSource: Hashable {
    case options, members, channels, issues, teams

    init(_ raw: String) {
        switch raw {
        case "members": self = .members
        case "channels": self = .channels
        case "issues": self = .issues
        case "teams": self = .teams
        default: self = .options
        }
    }
}

struct ChoiceSheet: View {
    var title: String
    var source: ChoiceSource
    var options: [ChoiceOption]
    var multiple: Bool
    var done: ([String]) -> Void
    var pickedIssue: ((Issue) -> Void)?
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: [String]
    @State private var query = ""
    @State private var found: [Issue] = []

    init(title: String, source: ChoiceSource, options: [ChoiceOption], multiple: Bool, selected: [String], done: @escaping ([String]) -> Void) {
        self.title = title
        self.source = source
        self.options = options
        self.multiple = multiple
        self.done = done
        _chosen = State(initialValue: selected)
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(rows, id: \.value) { row in
                    Button {
                        toggle(row.value)
                    } label: {
                        HStack(spacing: 12) {
                            icon(for: row.value)
                            Text(row.label).foregroundStyle(Color.ocForeground).lineLimit(1)
                            Spacer()
                            if chosen.contains(row.value) {
                                Image(systemName: "checkmark").font(.body.weight(.semibold)).foregroundStyle(Color.ocInfo)
                            }
                        }
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(chosen.contains(row.value) ? .isSelected : [])
                }
            }
            .listStyle(.plain)
            .overlay {
                if rows.isEmpty { ContentUnavailableView.search(text: query) }
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always))
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
                if multiple {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done", systemImage: "checkmark") {
                            done(chosen)
                            dismiss()
                        }
                    }
                }
            }
            .task(id: query) {
                guard source == .issues else { return }
                try? await Task.sleep(for: .milliseconds(250))
                let text = query.trimmingCharacters(in: .whitespaces)
                found = (try? await session.client.send(API.issues(session.id, IssueQuery(text: text.isEmpty ? nil : text)))) ?? []
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var rows: [ChoiceOption] {
        let all: [ChoiceOption] = switch source {
        case .options: options
        case .members: directory.people.filter { $0.kind == .human }.map { ChoiceOption(value: $0.userId, label: $0.name) }
        case .channels:
            directory.channels.filter { ($0.kind == .public || $0.kind == .private) && !$0.isArchived }
                .sorted { ($0.name ?? "") < ($1.name ?? "") }
                .map { ChoiceOption(value: $0.id, label: $0.name ?? "") }
        case .teams: directory.teams.map { ChoiceOption(value: $0.id, label: $0.name) }
        case .issues: found.prefix(50).map { ChoiceOption(value: $0.id, label: "\($0.identifier) \($0.title)") }
        }
        let needle = query.trimmingCharacters(in: .whitespaces)
        guard source != .issues, !needle.isEmpty else { return all }
        return all.filter { $0.label.localizedStandardContains(needle) }
    }

    @ViewBuilder
    private func icon(for value: String) -> some View {
        switch source {
        case .members:
            Avatar(member: directory.member(value), userId: value, size: 28)
        case .channels:
            Image(systemName: directory.channel(value)?.kind == .private ? "lock" : "number")
                .foregroundStyle(Color.ocMutedForeground)
                .frame(width: 28)
        default:
            EmptyView()
        }
    }

    func onIssue(_ picked: @escaping (Issue) -> Void) -> ChoiceSheet {
        var copy = self
        copy.pickedIssue = picked
        return copy
    }

    private func toggle(_ value: String) {
        guard multiple else {
            if let issue = found.first(where: { $0.id == value }) { pickedIssue?(issue) }
            done([value])
            dismiss()
            return
        }
        if let index = chosen.firstIndex(of: value) { chosen.remove(at: index) } else { chosen.append(value) }
    }
}
