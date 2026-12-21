import OpenCompanyKit
import SwiftUI

struct ProjectsView: View {
    @Environment(Directory.self) private var directory

    var body: some View {
        let groups = Dictionary(grouping: directory.projects, by: \.status)
        List {
            ForEach(ProjectStatus.allCases, id: \.self) { status in
                if let projects = groups[status], !projects.isEmpty {
                    Section {
                        ForEach(projects) { project in
                            NavigationLink(value: Route.project(project.id)) { ProjectRow(project: project) }
                                .listRowBackground(Color.ocBackground)
                                .listRowSeparator(.hidden)
                        }
                    } header: {
                        HStack(spacing: 6) {
                            GroupHeading(status.label)
                            Text(projects.count, format: .number).font(.footnote).foregroundStyle(Color.ocMutedForeground.opacity(0.7))
                        }
                    }
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if directory.projects.isEmpty {
                ContentUnavailableView("No projects yet", systemImage: "hexagon", description: Text("Projects group issues toward a goal."))
            }
        }
        .navigationTitle("Projects")
    }
}

private struct ProjectRow: View {
    var project: Project
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(spacing: 12) {
            ProjectIcon(status: project.status, size: 22)
            VStack(alignment: .leading, spacing: 3) {
                Text(project.name).font(.body).lineLimit(1)
                Text(meta).font(.footnote).foregroundStyle(Color.ocMutedForeground).lineLimit(1)
            }
            Spacer(minLength: 8)
            if project.scope > 0 {
                Text(project.progress, format: .percent.precision(.fractionLength(0)))
                    .font(.footnote)
                    .monospacedDigit()
                    .foregroundStyle(Color.ocMutedForeground)
                ProgressRing(progress: project.progress)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }

    private var meta: String {
        let lead = project.leadId.map { directory.name($0) } ?? String(localized: "No lead")
        guard let target = Format.due(project.targetDate) else { return lead }
        return "\(lead) · \(target.label)"
    }
}

struct ProjectView: View {
    var projectId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @State private var issues = Live<[Issue]>([])

    var body: some View {
        let project = directory.project(projectId)
        List {
            if let project {
                VStack(alignment: .leading, spacing: 14) {
                    ProjectIcon(status: project.status, size: 30)
                    Text(project.name).font(.title2.bold())
                    FlowLayout(spacing: 8) {
                        Chip(title: project.status.label) { ProjectIcon(status: project.status, size: 18) }
                        if let lead = project.leadId {
                            Chip(title: directory.name(lead)) { Avatar(member: directory.member(lead), userId: lead, size: 20) }
                        }
                        if let target = Format.due(project.targetDate) {
                            Chip(title: target.label) { Image(systemName: "calendar").font(.system(size: 15)) }
                        }
                    }
                    if project.scope > 0 {
                        VStack(alignment: .leading, spacing: 8) {
                            ProgressView(value: project.progress)
                                .tint(project.progress >= 1 ? Color.ocStatusDone : Color.ocStatusProgress)
                            Text("\(project.completed) of \(project.scope) issues done · \(project.progress, format: .percent.precision(.fractionLength(0)))")
                                .font(.footnote)
                                .foregroundStyle(Color.ocMutedForeground)
                        }
                    }
                    if !project.description.isEmpty {
                        MarkdownView(source: directory.markdown(project.description))
                    }
                }
                .padding(.vertical, 8)
                .listRowBackground(Color.ocBackground)
                .listRowSeparator(.hidden)
            }
            IssueSections(issues: issues.value, showAssignee: true, showProject: false)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("New issue", systemImage: "plus") { router.sheet = .newIssue(teamId: nil, projectId: projectId) }
            }
        }
        .onAppear {
            let scope = session.id
            let projectId = projectId
            issues.observe(session.store) { db in try db.fetch(Issue.self, in: scope, .json("projectId", projectId)) }
        }
        .task(id: session.generation) { try? await session.loadIssues(IssueQuery(projectId: projectId)) }
    }
}
