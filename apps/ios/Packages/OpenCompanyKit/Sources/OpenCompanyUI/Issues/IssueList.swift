import OpenCompanyKit
import SwiftUI

struct IssueRow: View {
    var issue: Issue
    var showAssignee = false
    var showProject = true
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            StatusIcon(status: directory.status(of: issue), size: 22)
                .padding(.top, 1)
            VStack(alignment: .leading, spacing: 3) {
                Text(issue.title)
                    .font(.body)
                    .foregroundStyle(Color.ocForeground)
                    .lineLimit(2)
                Text(meta)
                    .font(.footnote)
                    .foregroundStyle(Color.ocMutedForeground)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 4) {
                HStack(spacing: 8) {
                    if issue.priorityLevel != .none { PriorityIcon(priority: issue.priorityLevel) }
                    if showAssignee {
                        if let assignee = issue.assigneeId {
                            Avatar(member: directory.member(assignee), userId: assignee, size: 22)
                        } else {
                            Image(systemName: "person.crop.circle.badge.questionmark")
                                .font(.system(size: 18))
                                .foregroundStyle(Color.ocMutedForeground.opacity(0.6))
                        }
                    }
                }
                if let due = Format.due(issue.dueDate), directory.status(of: issue)?.category.isOpen ?? true {
                    Text(due.label)
                        .font(.footnote.weight(due.soon ? .semibold : .regular))
                        .foregroundStyle(due.soon ? Color.ocWarning : Color.ocMutedForeground)
                }
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }

    private var meta: String {
        var parts = [issue.identifier]
        if showProject, let project = directory.project(issue.projectId) { parts.append(project.name) }
        return parts.joined(separator: " · ")
    }
}

struct IssueSections: View {
    var issues: [Issue]
    var showAssignee = false
    var showProject = true
    @Environment(Directory.self) private var directory

    private struct Group: Identifiable {
        var id: String
        var name: String
        var category: StatusCategory
        var position: Int
        var issues: [Issue]
    }

    var body: some View {
        ForEach(groups) { group in
            Section {
                ForEach(group.issues) { issue in
                    NavigationLink(value: Route.issue(issue.id)) {
                        IssueRow(issue: issue, showAssignee: showAssignee, showProject: showProject)
                    }
                    .listRowBackground(Color.ocBackground)
                    .listRowSeparator(.hidden)
                }
            } header: {
                HStack(spacing: 6) {
                    GroupHeading(group.name)
                    Text(group.issues.count, format: .number).font(.footnote).foregroundStyle(Color.ocMutedForeground.opacity(0.7))
                }
            }
        }
    }

    private var groups: [Group] {
        var groups: [String: Group] = [:]
        for issue in issues {
            let status = directory.status(of: issue)
            let name = status?.name ?? String(localized: "Other")
            let key = "\(status?.category.rawValue ?? "unknown"):\(name.lowercased())"
            groups[key, default: Group(id: key, name: name, category: status?.category ?? .unknown, position: status?.position ?? .max, issues: [])].issues.append(issue)
        }
        let order = StatusCategory.allCases
        return groups.values
            .map { group in
                var group = group
                group.issues.sort(by: Self.rank)
                return group
            }
            .sorted {
                let left = order.firstIndex(of: $0.category) ?? order.count
                let right = order.firstIndex(of: $1.category) ?? order.count
                return left == right ? $0.position < $1.position : left < right
            }
    }

    static func rank(_ left: Issue, _ right: Issue) -> Bool {
        let a = left.priority == 0 ? 5 : left.priority
        let b = right.priority == 0 ? 5 : right.priority
        return a == b ? left.updatedAt > right.updatedAt : a < b
    }
}

struct MyIssuesView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(Router.self) private var router
    @AppStorage("issues.mine") private var mode = "assigned"
    @State private var issues = Live<[Issue]>([])

    private var query: IssueQuery {
        mode == "assigned"
            ? IssueQuery(assigneeId: session.meId, categories: [.backlog, .unstarted, .started])
            : IssueQuery(creatorId: session.meId, categories: [.backlog, .unstarted, .started])
    }

    var body: some View {
        List {
            Picker("Show", selection: $mode) {
                Text("Assigned").tag("assigned")
                Text("Created").tag("created")
            }
            .pickerStyle(.segmented)
            .listRowSeparator(.hidden)
            .listRowBackground(Color.ocBackground)
            IssueSections(issues: openIssues, showAssignee: mode == "created")
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if openIssues.isEmpty {
                ContentUnavailableView(
                    mode == "assigned" ? "Nothing assigned to you" : "No open issues you created",
                    systemImage: "circle.inset.filled",
                    description: Text("Open issues show up here.")
                )
                .padding(.top, 60)
            }
        }
        .navigationTitle("My issues")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("New issue", systemImage: "plus") { router.sheet = .newIssue(teamId: nil, projectId: nil) }
            }
        }
        .onAppear(perform: observe)
        .onChange(of: mode) { observe() }
        .task(id: "\(mode)-\(session.generation)") { try? await session.loadIssues(query) }
    }

    @Environment(Directory.self) private var directory

    private var openIssues: [Issue] {
        issues.value.filter { directory.status(of: $0)?.category.isOpen ?? true }
    }

    private func observe() {
        let scope = session.id
        let field = mode == "assigned" ? "assigneeId" : "creatorId"
        let me = session.meId
        issues.observe(session.store) { db in try db.fetch(Issue.self, in: scope, .json(field, me)) }
    }
}

struct TeamIssuesView: View {
    var teamId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @State private var issues = Live<[Issue]>([])
    @State private var showsCycles = false

    var body: some View {
        let team = directory.team(teamId)
        let open = issues.value.filter { directory.status(of: $0)?.category.isOpen ?? true }
        Group {
            if showsCycles, team?.usesCycles == true {
                TeamCycles(teamId: teamId)
            } else {
                List {
                    IssueSections(issues: open, showAssignee: true)
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .background(Color.ocBackground)
                .overlay {
                    if open.isEmpty {
                        ContentUnavailableView("No open issues", systemImage: "checkmark.circle", description: Text("New issues for this team show up here."))
                    }
                }
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            if team?.usesCycles == true {
                Picker("View", selection: $showsCycles) {
                    Text("Issues").tag(false)
                    Text("Cycles").tag(true)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(Color.ocBackground)
            }
        }
        .navigationTitle(team?.name ?? String(localized: "Issues"))
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("New issue", systemImage: "plus") { router.sheet = .newIssue(teamId: teamId, projectId: nil) }
            }
        }
        .onAppear {
            let scope = session.id
            let teamId = teamId
            issues.observe(session.store) { db in try db.fetch(Issue.self, in: scope, .parent(teamId)) }
        }
        .task(id: session.generation) {
            try? await session.loadIssues(IssueQuery(teamId: teamId, categories: [.backlog, .unstarted, .started]))
        }
    }
}
