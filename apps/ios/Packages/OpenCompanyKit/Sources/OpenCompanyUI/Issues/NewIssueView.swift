import OpenCompanyKit
import SwiftUI

struct NewIssueView: View {
    var teamId: String?
    var projectId: String?
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var details = ""
    @State private var draft = IssueDraft()
    @State private var creating = false
    @State private var error: String?
    @FocusState private var focus: Field?

    private enum Field {
        case title, details
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    if directory.teams.count > 1 {
                        Menu {
                            Picker("Team", selection: Binding { draft.teamId ?? "" } set: { pickTeam($0) }) {
                                ForEach(directory.teams) { Text($0.name).tag($0.id) }
                            }
                        } label: {
                            Chip(title: directory.team(draft.teamId)?.name ?? String(localized: "Team")) {
                                if let team = directory.team(draft.teamId) { Avatar(team: team, size: 20) }
                                Image(systemName: "chevron.down").font(.caption.weight(.bold)).foregroundStyle(Color.ocMutedForeground)
                            }
                        }
                    }
                    TextField("Issue title", text: $title, axis: .vertical)
                        .font(.title2.bold())
                        .focused($focus, equals: .title)
                        .submitLabel(.next)
                        .onSubmit { focus = .details }
                    TextField("Add description…", text: $details, axis: .vertical)
                        .font(.body)
                        .lineLimit(3...12)
                        .focused($focus, equals: .details)
                    PropertyChips(draft: draft, showsPlaceholders: true) { _, next in draft = next }
                    if let error {
                        Text(error).font(.footnote).foregroundStyle(Color.ocDestructive)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
            }
            .background(Color.ocBackground)
            .navigationTitle("New issue")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create", systemImage: "arrow.up", action: create)
                        .disabled(creating || title.trimmingCharacters(in: .whitespaces).isEmpty || draft.teamId == nil)
                }
            }
        }
        .interactiveDismissDisabled(!title.isEmpty || !details.isEmpty)
        .onAppear {
            guard draft.teamId == nil else { return }
            draft.projectId = projectId
            draft.assigneeId = nil
            pickTeam(teamId ?? directory.teams.first?.id ?? "")
            focus = .title
        }
    }

    private func pickTeam(_ id: String) {
        draft.teamId = id
        draft.statusId = directory.team(id)?.defaultStatus?.id
    }

    private func create() {
        guard let teamId = draft.teamId else { return }
        creating = true
        var change = IssueChange().title(title.trimmingCharacters(in: .whitespacesAndNewlines)).priority(draft.priority)
        if !details.isEmpty { change = change.description(details) }
        if let status = draft.statusId { change = change.status(status) }
        if let assignee = draft.assigneeId { change = change.assignee(assignee) }
        if !draft.labelIds.isEmpty { change = change.labels(draft.labelIds) }
        if let project = draft.projectId { change = change.project(project) }
        if let due = draft.dueDate { change = change.dueDate(due) }
        let pending = change
        Task {
            defer { creating = false }
            do {
                let issue = try await session.createIssue(in: teamId, pending)
                dismiss()
                router.open(.issue(issue.id))
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
