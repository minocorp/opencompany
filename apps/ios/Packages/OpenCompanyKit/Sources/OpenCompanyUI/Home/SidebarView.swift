import OpenCompanyKit
import SwiftUI

struct SidebarView: View {
    @Environment(Router.self) private var router
    @Environment(AccountSession.self) private var account
    @Environment(WorkspaceSession.self) private var session

    var body: some View {
        @Bindable var router = router
        List(selection: $router.selection) {
            Section {
                NavigationLink(value: Route.inbox) {
                    Label("Inbox", systemImage: "tray").badge(session.unreadInbox)
                }
                NavigationLink(value: Route.myIssues) {
                    Label("My issues", systemImage: "circle.inset.filled")
                }
                NavigationLink(value: Route.search) {
                    Label("Search", systemImage: "magnifyingglass")
                }
                NavigationLink(value: Route.projects) {
                    Label("Projects", systemImage: "hexagon")
                }
                if session.callsAvailable {
                    NavigationLink(value: Route.calls) {
                        Label("Calls", systemImage: "headphones")
                    }
                }
            }
            SidebarSections()
        }
        .listStyle(.sidebar)
        .navigationTitle(account.workspaces.value.first { $0.id == session.id }?.name ?? String(localized: "Home"))
        .toolbarTitleMenu { WorkspaceMenu() }
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                NewItemsMenu()
                Button {
                    router.sheet = .settings
                } label: {
                    Avatar(seed: account.account.userId, path: account.me.value?.avatarId.map { "avatars/\(account.account.userId)/\($0)" }, size: 28)
                }
                .accessibilityLabel("Settings")
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) { ConnectionBanner() }
    }
}

private struct SidebarSections: View {
    @Environment(Directory.self) private var directory

    var body: some View {
        let channels = directory.channels.filter { $0.archivedAt == nil }
        let rooms = channels.filter { ($0.kind == .public || $0.kind == .private) && $0.joined }
            .sorted { ($0.position ?? "", $0.name ?? "") < ($1.position ?? "", $1.name ?? "") }
        let directs = channels.filter { $0.kind == .direct && !$0.hidden }
            .sorted { ($0.lastMessageId ?? $0.id) > ($1.lastMessageId ?? $1.id) }
        if !directory.favorites.isEmpty {
            Section("Favorites") { ForEach(directory.favorites) { FavoriteRow(favorite: $0) } }
        }
        Section("Channels") {
            ForEach(rooms) { ChannelRow(channel: $0) }
            NavigationLink(value: Route.browseChannels) {
                Label("Browse channels", systemImage: "magnifyingglass")
            }
        }
        if !directs.isEmpty {
            Section("Direct messages") { ForEach(directs) { ChannelRow(channel: $0) } }
        }
        let pages = directory.documents.filter { $0.parentId == nil }.sorted { $0.position < $1.position }
        if !pages.isEmpty {
            Section("Pages") {
                ForEach(pages) { page in
                    NavigationLink(value: Route.document(page.id)) {
                        PlaceRow(title: page.displayTitle) { DocumentIcon(icon: page.icon) }
                    }
                }
            }
        }
        if !directory.teams.isEmpty {
            Section("Teams") {
                ForEach(directory.teams) { team in
                    NavigationLink(value: Route.team(team.id)) {
                        PlaceRow(title: team.name) { Avatar(team: team, size: 24) }
                    }
                }
            }
        }
    }
}
