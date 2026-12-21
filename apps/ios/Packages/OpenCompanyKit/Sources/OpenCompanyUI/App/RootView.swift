import OpenCompanyKit
import SwiftUI

public struct RootView: View {
    @Environment(AppModel.self) private var app

    public init() {}

    public var body: some View {
        @Bindable var app = app
        Group {
            if let session = app.session {
                AccountView(session: session)
            } else {
                OnboardingView()
            }
        }
        .environment(\.calls, app.calls)
        .preferredColorScheme(app.appearance.scheme)
        .tint(Color.ocForeground)
        .sheet(isPresented: $app.addingAccount) {
            OnboardingView(cancellable: true)
        }
        .alert(app.notice ?? "", isPresented: Binding { app.notice != nil } set: { if !$0 { app.notice = nil } }) {
            Button("OK", role: .cancel) {}
        }
    }
}

private struct AccountView: View {
    var session: AccountSession
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if let workspace = session.workspace {
                WorkspaceShell(workspace: workspace)
                    .environment(workspace)
                    .environment(app.directory(for: workspace))
                    .id(workspace.id)
            } else if session.loaded, session.workspaces.value.isEmpty {
                NoWorkspaceView()
            } else {
                Color.ocBackground.ignoresSafeArea()
            }
        }
        .environment(session)
        .environment(\.imageLoader, app.imageLoader(for: session))
        .onChange(of: session.loaded) { app.resolvePendingLink() }
    }
}

private struct NoWorkspaceView: View {
    @Environment(AppModel.self) private var app
    @Environment(AccountSession.self) private var session
    @Environment(\.openURL) private var openURL

    var body: some View {
        NavigationStack {
            ContentUnavailableView {
                Label("No workspaces yet", systemImage: "building.2")
            } description: {
                Text("Ask a teammate for an invite link, or create a workspace on the web.")
            } actions: {
                Button("Open \(session.account.serverName)") { openURL(session.account.server) }
                Button("Sign out", role: .destructive) { Task { await app.signOut() } }
            }
            .background(Color.ocBackground)
            .refreshable { try? await session.refresh() }
        }
    }
}

struct WorkspaceShell: View {
    var workspace: WorkspaceSession
    @Environment(AppModel.self) private var app
    @Environment(AccountSession.self) private var account
    @Environment(\.horizontalSizeClass) private var sizeClass

    var body: some View {
        @Bindable var router = app.router
        Group {
            if sizeClass == .regular {
                SplitShell()
            } else {
                TabShell()
            }
        }
        .environment(app.router)
        .safeAreaInset(edge: .top, spacing: 0) {
            if let calls = app.calls { CallBanner(calls: calls) }
        }
        .onAppear { router.regular = sizeClass == .regular }
        .onChange(of: sizeClass) { router.regular = sizeClass == .regular }
        .task(id: workspace.id) { app.calls?.watch(workspace, account: account) }
        .onChange(of: app.calls?.isExpanded) {
            if app.calls?.isExpanded == true { router.sheet = nil }
        }
        .fullScreenCover(isPresented: Binding {
            app.calls?.isExpanded == true && app.calls?.activeCallId != nil
        } set: {
            app.calls?.isExpanded = $0
        }) {
            if let calls = app.calls {
                CallStage(calls: calls)
                    .environment(workspace)
                    .environment(app.directory(for: workspace))
                    .environment(app.router)
            }
        }
        .sheet(item: $router.sheet) { sheet in
            Group {
                switch sheet {
                case .settings: SettingsView()
                case .newIssue(let teamId, let projectId): NewIssueView(teamId: teamId, projectId: projectId)
                case .newMessage: NewMessageView()
                case .newChannel: NewChannelView()
                case .channelInfo(let id): ChannelInfoView(channelId: id)
                case .newPage(let parentId): PageDetailsSheet(page: nil, parentId: parentId)
                }
            }
            .environment(workspace)
            .environment(app.directory(for: workspace))
            .environment(app.router)
        }
    }
}

private struct TabShell: View {
    @Environment(Router.self) private var router
    @Environment(WorkspaceSession.self) private var session

    var body: some View {
        @Bindable var router = router
        TabView(selection: $router.tab) {
            Tab("Home", systemImage: "house", value: AppTab.home) {
                NavigationStack(path: $router.home) { HomeView().routes() }
            }
            Tab("Inbox", systemImage: "tray", value: AppTab.inbox) {
                NavigationStack(path: $router.inbox) { InboxView().routes() }
            }
            .badge(session.unreadInbox)
            Tab("My issues", systemImage: "circle.inset.filled", value: AppTab.issues) {
                NavigationStack(path: $router.issues) { MyIssuesView().routes() }
            }
            Tab(value: AppTab.search, role: .search) {
                NavigationStack(path: $router.search) { SearchView().routes() }
            }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
    }
}

private struct SplitShell: View {
    @Environment(Router.self) private var router
    @State private var visibility = NavigationSplitViewVisibility.all

    var body: some View {
        @Bindable var router = router
        NavigationSplitView(columnVisibility: $visibility) {
            SidebarView()
        } detail: {
            NavigationStack(path: $router.detail) {
                Group {
                    if let selection = router.selection {
                        RouteView(route: selection)
                    } else {
                        ContentUnavailableView("Nothing selected", systemImage: "sidebar.left")
                    }
                }
                .routes()
            }
            .id(router.selection)
        }
        .navigationSplitViewStyle(.balanced)
        .inspector(isPresented: Binding { router.sideThread != nil } set: { if !$0 { router.sideThread = nil } }) {
            if let thread = router.sideThread {
                NavigationStack {
                    ThreadView(channelId: thread.channel, rootId: thread.root)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Close", systemImage: "xmark") { router.sideThread = nil }
                            }
                        }
                }
                .id(thread)
                .inspectorColumnWidth(min: 320, ideal: 380, max: 460)
            }
        }
        .onGeometryChange(for: Bool.self) { $0.size.width >= 1100 } action: { router.setRoomy($0) }
        .onChange(of: router.selection) { router.sideThread = nil }
    }
}

extension View {
    func routes() -> some View {
        navigationDestination(for: Route.self) { route in
            RouteView(route: route)
        }
    }
}

struct RouteView: View {
    var route: Route

    var body: some View {
        switch route {
        case .channel(let id): ChannelView(channelId: id)
        case .thread(let channel, let root): ThreadView(channelId: channel, rootId: root)
        case .issue(let id): IssueView(issueId: id)
        case .issueKey(let key): IssueLookupView(identifier: key)
        case .document(let id): PageView(documentId: id)
        case .project(let id): ProjectView(projectId: id)
        case .projects: ProjectsView()
        case .team(let id): TeamIssuesView(teamId: id)
        case .inbox: InboxView()
        case .myIssues: MyIssuesView()
        case .search: SearchView()
        case .browseChannels: BrowseChannelsView()
        case .cycle(let id): CycleView(cycleId: id)
        case .calls: CallsView()
        }
    }
}
