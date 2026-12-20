import OpenCompanyKit
import SwiftUI

struct InboxView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @AppStorage("inbox.filter") private var filter = InboxFilter.unread.rawValue
    @State private var items = Live<[InboxItem]>([])
    @State private var more = false

    private var current: InboxFilter { InboxFilter(rawValue: filter) ?? .unread }

    var body: some View {
        let visible = current == .unread ? items.value.filter(\.isUnread) : items.value
        let days = Dictionary(grouping: visible) { Calendar.current.startOfDay(for: $0.createdAt) }
        List {
            Picker("Show", selection: $filter) {
                Text("Unread").tag(InboxFilter.unread.rawValue)
                Text("All").tag(InboxFilter.all.rawValue)
            }
            .pickerStyle(.segmented)
            .listRowSeparator(.hidden)
            .listRowBackground(Color.ocBackground)
            ForEach(days.keys.sorted(by: >), id: \.self) { day in
                Section {
                    ForEach(days[day] ?? []) { item in
                        Button { open(item) } label: { InboxRow(item: item) }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing) {
                                if item.isUnread {
                                    Button("Done", systemImage: "checkmark") { Task { await session.markDone([item]) } }
                                        .tint(Color.ocSuccess)
                                }
                            }
                            .onAppear {
                                if item.id == visible.last?.id, more { Task { await loadMore(after: item) } }
                            }
                            .listRowBackground(Color.ocBackground)
                            .listRowSeparator(.hidden)
                    }
                } header: {
                    GroupHeading(Format.day(day))
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if visible.isEmpty {
                ContentUnavailableView(
                    "You’re all caught up",
                    systemImage: "tray",
                    description: Text("Mentions, replies and assignments land here.")
                )
                .padding(.top, 60)
            }
        }
        .navigationTitle("Inbox")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button("Mark all as done", systemImage: "checkmark.circle") { Task { await session.markAllDone() } }
                        .disabled(!items.value.contains(where: \.isUnread))
                } label: {
                    Label("More", systemImage: "ellipsis")
                }
            }
        }
        .onAppear {
            let scope = session.id
            items.observe(session.store) { db in try db.fetch(InboxItem.self, in: scope, descending: true) }
        }
        .task(id: "\(filter)-\(session.generation)") {
            more = (try? await session.loadInbox(current)) ?? false
        }
    }

    private func loadMore(after item: InboxItem) async {
        more = false
        more = (try? await session.loadInbox(current, before: item)) ?? false
    }

    private func open(_ item: InboxItem) {
        Task { await session.markDone([item]) }
        if let message = item.message {
            router.open(directory.route(for: message))
        } else if let issue = item.issue {
            router.open(.issue(issue.id))
        } else if let document = item.document {
            router.open(.document(document.id))
        }
    }
}

struct InboxRow: View {
    var item: InboxItem
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Avatar(member: directory.member(item.actorId), userId: item.actorId ?? item.id, size: 36)
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    headline
                        .font(.subheadline)
                        .lineLimit(2)
                    Spacer(minLength: 6)
                    Text(Format.stamp(item.createdAt))
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                        .monospacedDigit()
                }
                detail
                    .font(.subheadline)
                    .foregroundStyle(Color.ocMutedForeground)
                    .lineLimit(2)
            }
        }
        .padding(.vertical, 6)
        .padding(.leading, 4)
        .overlay(alignment: .leading) {
            if item.isUnread {
                Circle().fill(Color.ocInfo).frame(width: 8, height: 8).offset(x: -12, y: -2)
            }
        }
        .opacity(item.isUnread ? 1 : 0.72)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private var place: String {
        if let message = item.message { return directory.place(ofChannel: message.channelId).label }
        if let issue = item.issue { return issue.identifier }
        return item.document?.title ?? ""
    }

    private var headline: Text {
        let actor = Text(directory.name(item.actorId)).fontWeight(.semibold)
        let where_ = Text(place).fontWeight(.semibold)
        switch item.reason {
        case .mention: return Text("\(actor) mentioned you in \(where_)")
        case .reply: return Text("\(actor) replied in \(where_)")
        case .comment: return Text("\(actor) commented on \(where_)")
        case .assigned: return Text("\(actor) assigned you")
        case .pageMention: return Text("\(actor) mentioned you in \(where_)")
        case .unknown: return Text("\(actor) in \(where_)")
        }
    }

    @ViewBuilder
    private var detail: some View {
        if let message = item.message {
            Text(directory.preview(message.body))
        } else if let issue = item.issue {
            HStack(spacing: 6) {
                if let full = directory.issueSummary(issue.id) {
                    StatusIcon(status: directory.status(of: full), size: 16)
                }
                Text(issue.identifier).foregroundStyle(Color.ocMutedForeground)
                Text(issue.title).foregroundStyle(Color.ocForeground)
            }
            .lineLimit(1)
        } else if let document = item.document {
            Text(document.title)
        }
    }
}
