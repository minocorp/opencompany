import OpenCompanyKit
import SwiftUI
import UIKit

struct IssueView: View {
    var issueId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(AccountSession.self) private var account
    @Environment(\.openURL) private var openURL
    @State private var issue = Live<Issue?>(nil)
    @State private var activity = Live<[IssueActivity]>([])
    @State private var comments = Live(TimelineData())
    @State private var editing: Message?
    @State private var renaming = false
    @State private var title = ""
    @State private var error: String?
    @State private var tools: [AvailableTool] = []
    @State private var run = BotToolRun()
    @State private var tray = AttachmentTray()
    @State private var cycles = Live<[Cycle]>([])

    var body: some View {
        Group {
            if let issue = issue.value {
                content(issue)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.ocBackground)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
            Button("OK", role: .cancel) {}
        }
        .alert("Rename issue", isPresented: $renaming) {
            TextField("Title", text: $title)
            Button("Cancel", role: .cancel) {}
            Button("Save") {
                guard let current = issue.value else { return }
                let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !trimmed.isEmpty, trimmed != current.title else { return }
                change(current, IssueChange().title(trimmed))
            }
        }
        .onAppear {
            let scope = session.id
            let issueId = issueId
            issue.observe(session.store) { db in try db.fetchOne(Issue.self, key: issueId, in: scope) }
            activity.observe(session.store) { db in try db.fetch(IssueActivity.self, in: scope, .parent(issueId)) }
        }
        .onChange(of: issue.value?.channelId, initial: true) { _, channelId in
            guard let channelId else { return }
            let scope = session.id
            comments.observe(session.store) { db in
                TimelineData(
                    messages: try db.fetch(Message.self, in: scope, .parent(channelId)),
                    drafts: try db.fetch(Draft.self, in: scope, .parent(channelId))
                )
            }
        }
        .task(id: session.generation) {
            await session.refreshIssue(issueId)
            if let channelId = issue.value?.channelId { _ = try? await session.loadMessages(in: channelId) }
        }
        .task(id: session.generation) { tools = await session.availableTools(.issueAction) }
        .onChange(of: issue.value?.teamId, initial: true) { _, teamId in
            guard let teamId, directory.team(teamId)?.usesCycles == true else { return }
            let scope = session.id
            cycles.observe(session.store) { db in try db.fetch(Cycle.self, in: scope, .parent(teamId)) }
            Task { try? await session.loadCycles(teamId) }
        }
    }

    private func content(_ issue: Issue) -> some View {
        let team = directory.team(issue.teamId)
        let entries = TimelineEntry.build(messages: comments.value.messages, drafts: comments.value.drafts, me: session.meId, threadRoot: "")
        return ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 6) {
                        if let team { Avatar(team: team, size: 18) }
                        Text(team?.name ?? "")
                        Text("›").foregroundStyle(Color.ocMutedForeground.opacity(0.6))
                        Text(issue.identifier)
                    }
                    .font(.subheadline)
                    .foregroundStyle(Color.ocMutedForeground)
                    Text(issue.title)
                        .font(.title2.bold())
                        .foregroundStyle(Color.ocForeground)
                        .onTapGesture {
                            title = issue.title
                            renaming = true
                        }
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityHint("Double-tap to rename")
                    PropertyChips(draft: draft(issue), showsPlaceholders: true, cycles: cycles.value) { change, _ in
                        self.change(issue, change)
                    }
                    BotToolStatus(run: run)
                    if issue.description.isEmpty {
                        Text("No description")
                            .foregroundStyle(Color.ocMutedForeground)
                    } else {
                        MarkdownView(source: directory.markdown(issue.description))
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                if !activity.value.isEmpty {
                    Text("Activity")
                        .font(.headline)
                        .padding(.horizontal, 16)
                        .padding(.top, 28)
                        .padding(.bottom, 6)
                    ForEach(activity.value) { change in
                        ActivityRow(activity: change, team: team)
                    }
                }
                if !entries.isEmpty {
                    Text("Comments")
                        .font(.headline)
                        .padding(.horizontal, 16)
                        .padding(.top, 24)
                        .padding(.bottom, 2)
                    ForEach(entries) { entry in
                        EntryView(entry: entry, actions: actions)
                    }
                }
            }
            .frame(maxWidth: 720, alignment: .leading)
            .frame(maxWidth: .infinity)
            .padding(.bottom, 12)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color.ocBackground)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            Composer(
                placeholder: String(localized: "Leave a comment"),
                channelId: issue.channelId,
                tray: tray,
                editing: $editing,
                send: { body, _, attachments in session.send(body, in: issue.channelId, attachments: attachments) },
                save: { message, body in Task { await perform { try await session.edit(message, body: body) } } }
            )
        }
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                let favorite = directory.favorite(.issue(issue.id))
                Button(favorite == nil ? "Add to favorites" : "Remove from favorites", systemImage: favorite == nil ? "star" : "star.fill") {
                    Task { await perform { try await session.toggleFavorite(.issue(issue.id), existing: favorite) } }
                }
                Menu {
                    Button("Rename", systemImage: "pencil") {
                        title = issue.title
                        renaming = true
                    }
                    if let url = webURL(issue) {
                        Button("Copy link", systemImage: "link") { UIPasteboard.general.url = url }
                        Button("Open in browser", systemImage: "safari") { openURL(url) }
                    }
                    BotToolsSection(tools: tools) { tool in
                        Task {
                            await run.run(tool, surface: .issueAction, context: ToolContext(channelId: issue.channelId, issueId: issue.id), session: session)
                        }
                    }
                } label: {
                    Label("More", systemImage: "ellipsis")
                }
            }
        }
    }

    private func draft(_ issue: Issue) -> IssueDraft {
        IssueDraft(
            teamId: issue.teamId,
            statusId: issue.statusId,
            priority: issue.priorityLevel,
            assigneeId: issue.assigneeId,
            labelIds: issue.labelIds,
            projectId: issue.projectId,
            dueDate: issue.dueDate,
            cycleId: issue.cycleId
        )
    }

    private func webURL(_ issue: Issue) -> URL? {
        guard let slug = account.workspaces.value.first(where: { $0.id == session.id })?.slug else { return nil }
        return account.account.server.appending(path: "\(slug)/issue/\(issue.identifier)")
    }

    private func change(_ issue: Issue, _ change: IssueChange) {
        Task { await perform { try await session.update(issue, change) } }
    }

    private var actions: MessageActions {
        MessageActions(
            reply: nil,
            edit: { editing = $0 },
            react: { emoji, message in Task { await session.toggleReaction(emoji, on: message) } },
            delete: { message in Task { await perform { try await session.delete(message) } } },
            openThread: nil,
            retry: { session.retry($0) },
            discard: { session.discard($0) }
        )
    }

    private func perform(_ work: () async throws -> Void) async {
        do {
            try await work()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct ActivityRow: View {
    var activity: IssueActivity
    var team: Team?
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Avatar(member: directory.member(activity.actorId), userId: activity.actorId ?? activity.id, size: 20)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 5 }
            Text("\(Text(directory.name(activity.actorId)).fontWeight(.semibold).foregroundStyle(Color.ocForeground)) \(summary) · \(Format.relative(activity.createdAt))")
                .font(.subheadline)
                .foregroundStyle(Color.ocMutedForeground)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 5)
    }

    private var summary: String {
        switch activity.field {
        case .created: return String(localized: "created the issue")
        case .title: return String(localized: "renamed it to “\(activity.to?.string ?? "")”")
        case .status:
            let name = activity.to?.string.flatMap { team?.status($0)?.name }
            return name.map { String(localized: "moved it to \($0)") } ?? String(localized: "changed the status")
        case .priority:
            let priority = activity.to?.number.flatMap { Priority(rawValue: Int($0)) } ?? .none
            return priority == .none ? String(localized: "removed the priority") : String(localized: "set the priority to \(priority.label)")
        case .assignee:
            guard let id = activity.to?.string else { return String(localized: "removed the assignee") }
            return id == activity.actorId ? String(localized: "took it") : String(localized: "assigned it to \(directory.name(id))")
        case .labels: return String(localized: "changed the labels")
        case .dueDate:
            guard let due = Format.due(activity.to?.string) else { return String(localized: "removed the due date") }
            return String(localized: "set the due date to \(due.label)")
        case .project:
            guard let project = directory.project(activity.to?.string) else { return String(localized: "removed it from the project") }
            return String(localized: "moved it to \(project.name)")
        case .parent: return String(localized: "changed the parent issue")
        case .cycle: return String(localized: "changed the cycle")
        case .unknown: return String(localized: "updated the issue")
        }
    }
}

struct IssueLookupView: View {
    var identifier: String
    @Environment(WorkspaceSession.self) private var session
    @State private var issueId: String?
    @State private var missing = false

    var body: some View {
        Group {
            if let issueId {
                IssueView(issueId: issueId)
            } else if missing {
                ContentUnavailableView("Issue not found", systemImage: "questionmark.circle", description: Text("\(identifier) was deleted or you can’t see it."))
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .background(Color.ocBackground)
        .task {
            let scope = session.id
            let key = identifier
            if let cached = try? await session.store.read({ db in try db.fetch(Issue.self, in: scope, .json("identifier", key)).first }) {
                issueId = cached.id
                return
            }
            do {
                issueId = try await session.issue(identifier: identifier).id
            } catch {
                missing = true
            }
        }
    }
}
