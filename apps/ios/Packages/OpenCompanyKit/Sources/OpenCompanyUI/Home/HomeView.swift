import OpenCompanyKit
import SwiftUI

struct HomeView: View {
    @Environment(Router.self) private var router
    @Environment(AccountSession.self) private var account
    @Environment(WorkspaceSession.self) private var session
    @Environment(AppModel.self) private var app

    var body: some View {
        List {
            Group {
                Section {
                    NavigationLink(value: Route.projects) {
                        PlaceRow(title: String(localized: "Projects")) { RowSymbol("hexagon") }
                    }
                    if session.callsAvailable {
                        NavigationLink(value: Route.calls) {
                            PlaceRow(title: String(localized: "Calls")) { RowSymbol("headphones") }
                        }
                    }
                }
                HomeSections()
            }
            .listRowBackground(Color.ocBackground)
            .listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .navigationTitle(account.workspaces.value.first { $0.id == session.id }?.name ?? String(localized: "Home"))
        .toolbarTitleMenu { WorkspaceMenu() }
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                NewItemsMenu()
                Button {
                    router.sheet = .settings
                } label: {
                    Avatar(seed: account.account.userId, path: account.me.value?.avatarId.map { "avatars/\(account.account.userId)/\($0)" }, size: 30)
                }
                .accessibilityLabel("Settings")
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) { ConnectionBanner() }
    }
}

struct HomeSections: View {
    @Environment(Directory.self) private var directory
    @Environment(WorkspaceSession.self) private var session

    var body: some View {
        let channels = directory.channels.filter { $0.archivedAt == nil }
        let rooms = channels.filter { ($0.kind == .public || $0.kind == .private) && $0.joined }
            .sorted { ($0.position ?? "", $0.name ?? "") < ($1.position ?? "", $1.name ?? "") }
        let directs = channels.filter { $0.kind == .direct && !$0.hidden }
            .sorted { ($0.lastMessageId ?? $0.id) > ($1.lastMessageId ?? $1.id) }
        if !directory.favorites.isEmpty {
            Section { ForEach(directory.favorites) { FavoriteRow(favorite: $0) } } header: { GroupHeading("Favorites") }
        }
        let loose = rooms.filter { channel in channel.categoryId == nil || !directory.categories.contains { $0.id == channel.categoryId } }
        Section {
            ForEach(loose) { ChannelRow(channel: $0) }
        } header: {
            HStack {
                GroupHeading("Channels")
                Spacer()
                NavigationLink(value: Route.browseChannels) {
                    Text("See all").font(.footnote.weight(.semibold)).foregroundStyle(Color.ocInfo)
                }
                .buttonStyle(.plain)
            }
        }
        ForEach(directory.categories) { category in
            let members = rooms.filter { $0.categoryId == category.id }
            if !members.isEmpty {
                Section { ForEach(members) { ChannelRow(channel: $0) } } header: { GroupHeading(category.name) }
            }
        }
        if !directs.isEmpty {
            Section { ForEach(directs) { ChannelRow(channel: $0) } } header: { GroupHeading("Direct messages") }
        }
        let pages = directory.documents.filter { $0.parentId == nil }.sorted { $0.position < $1.position }
        if !pages.isEmpty {
            Section {
                ForEach(pages) { page in
                    NavigationLink(value: Route.document(page.id)) {
                        PlaceRow(title: page.displayTitle) { DocumentIcon(icon: page.icon) }
                    }
                }
            } header: {
                GroupHeading("Pages")
            }
        }
        if !directory.teams.isEmpty {
            Section {
                ForEach(directory.teams) { team in
                    NavigationLink(value: Route.team(team.id)) {
                        PlaceRow(title: team.name) { Avatar(team: team, size: 24) }
                    }
                }
            } header: {
                GroupHeading("Teams")
            }
        }
    }
}

struct NewItemsMenu: View {
    @Environment(Router.self) private var router

    var body: some View {
        Menu {
            Button("New message", systemImage: "bubble.left") { router.sheet = .newMessage }
            Button("New channel", systemImage: "number") { router.sheet = .newChannel }
            Button("New page", systemImage: "doc.badge.plus") { router.sheet = .newPage(parentId: nil) }
            Button("New issue", systemImage: "plus.circle") { router.sheet = .newIssue(teamId: nil, projectId: nil) }
        } label: {
            Label("New", systemImage: "square.and.pencil")
        }
    }
}

struct ChannelRow: View {
    var channel: Channel
    @Environment(Directory.self) private var directory
    @Environment(WorkspaceSession.self) private var session

    var body: some View {
        NavigationLink(value: Route.channel(channel.id)) {
            PlaceRow(
                title: directory.title(of: channel),
                unread: channel.isUnread,
                count: channel.mentionCount > 0 ? channel.mentionCount : (channel.kind == .direct && channel.isUnread ? channel.unreadCount : nil),
                muted: channel.muted
            ) {
                ChannelIcon(channel: channel, size: 24)
            }
        }
    }
}

struct ChannelIcon: View {
    var channel: Channel
    var size: CGFloat
    @Environment(Directory.self) private var directory
    @Environment(WorkspaceSession.self) private var session

    var body: some View {
        switch channel.kind {
        case .direct:
            let others = directory.others(in: channel)
            if others.count == 1, let id = others.first {
                Avatar(member: directory.member(id), userId: id, size: size, online: session.online.contains(id))
            } else {
                AvatarStack(userIds: others, size: size * 0.75)
                    .frame(width: size, height: size)
            }
        case .private:
            RowSymbol("lock")
        default:
            RowSymbol("number")
        }
    }
}

struct FavoriteRow: View {
    var favorite: Favorite
    @Environment(Directory.self) private var directory

    var body: some View {
        if let id = favorite.channelId, let channel = directory.channel(id) {
            ChannelRow(channel: channel)
        } else if let issue = favorite.issue {
            NavigationLink(value: Route.issue(issue.id)) {
                let status = directory.team(issue.teamId)?.status(issue.statusId)
                PlaceRow(title: issue.title) { StatusIcon(status: status, size: 22) }
            }
        } else if let id = favorite.documentId {
            NavigationLink(value: Route.document(id)) {
                let document = directory.document(id)
                PlaceRow(title: document?.displayTitle ?? String(localized: "Page")) { DocumentIcon(icon: document?.icon) }
            }
        }
    }
}

struct DocumentIcon: View {
    var icon: String?

    var body: some View {
        if let icon, !icon.isEmpty {
            Text(icon).font(.system(size: 18)).frame(width: 24, height: 24)
        } else {
            RowSymbol("doc.text")
        }
    }
}

struct PlaceRow<Icon: View>: View {
    var title: String
    var unread = false
    var count: Int?
    var muted = false
    @ViewBuilder var icon: Icon

    var body: some View {
        HStack(spacing: 12) {
            icon.frame(width: 26, height: 26)
            Text(title)
                .font(.body.weight(unread ? .semibold : .regular))
                .foregroundStyle(muted ? Color.ocMutedForeground : Color.ocForeground)
                .lineLimit(1)
            Spacer(minLength: 8)
            if let count, count > 0 {
                Text(count, format: .number)
                    .font(.footnote.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(Color.ocPrimaryForeground)
                    .padding(.horizontal, 7)
                    .frame(minWidth: 22, minHeight: 22)
                    .background(Color.ocPrimary, in: .capsule)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(count.map { String(localized: "\($0) unread") } ?? (unread ? String(localized: "Unread") : ""))
    }
}

struct RowSymbol: View {
    var name: String

    init(_ name: String) {
        self.name = name
    }

    var body: some View {
        Image(systemName: name)
            .font(.system(size: 18, weight: .medium))
            .foregroundStyle(Color.ocMutedForeground)
            .frame(width: 24, height: 24)
    }
}

struct GroupHeading: View {
    var title: Text

    init(_ key: LocalizedStringKey) {
        title = Text(key)
    }

    @_disfavoredOverload
    init<Title: StringProtocol>(_ title: Title) {
        self.title = Text(title)
    }

    var body: some View {
        title
            .font(.footnote.weight(.semibold))
            .foregroundStyle(Color.ocMutedForeground)
            .textCase(nil)
    }
}

struct WorkspaceMenu: View {
    @Environment(AppModel.self) private var app
    @Environment(AccountSession.self) private var account
    @Environment(WorkspaceSession.self) private var session
    @Environment(\.openURL) private var openURL

    var body: some View {
        ForEach(account.workspaces.value) { workspace in
            Button {
                app.select(workspace: workspace.id)
            } label: {
                Label(workspace.name, systemImage: workspace.id == session.id ? "checkmark" : "")
                let count = account.unreadCount(for: workspace.id)
                if count > 0 { Text("\(count) unread") }
            }
        }
        if let workspace = account.workspaces.value.first(where: { $0.id == session.id }) {
            Divider()
            Button("Workspace settings", systemImage: "arrow.up.right") {
                openURL(account.account.server.appending(path: "\(workspace.slug)/settings"))
            }
        }
    }
}

struct ConnectionBanner: View {
    @Environment(WorkspaceSession.self) private var session
    @State private var visible = false

    var body: some View {
        Group {
            if visible {
                Label("Waiting for network…", systemImage: "wifi.slash")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color.ocMutedForeground)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(Color.ocBackground)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.default, value: visible)
        .task(id: session.connection == .offline) {
            guard session.connection == .offline else {
                visible = false
                return
            }
            try? await Task.sleep(for: .seconds(2))
            visible = session.connection == .offline
        }
    }
}
