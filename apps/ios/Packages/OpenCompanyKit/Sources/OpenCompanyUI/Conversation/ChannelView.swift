import OpenCompanyKit
import SwiftUI

struct ChannelView: View {
    var channelId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.openURL) private var openURL
    @Environment(AccountSession.self) private var account
    @State private var data = Live(TimelineData())
    @State private var hasOlder = false
    @State private var loadingOlder = false
    @State private var editing: Message?
    @State private var error: String?
    @State private var tools: [AvailableTool] = []
    @State private var showsHome = false
    @State private var tray = AttachmentTray()

    private var channel: Channel? { directory.channel(channelId) }
    private var homeBot: Bot? { channel.flatMap { directory.homeBot(of: $0) } }

    var body: some View {
        Group {
            if showsHome, let bot = homeBot, let home = bot.home {
                AppFrameView(botId: bot.id, resourceUri: home, source: .home(bot.id), fills: true)
                    .background(Color.ocBackground)
            } else {
                timeline
                    .modifier(AttachmentDrop(tray: canPost ? tray : nil))
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if showsHome && homeBot != nil {
                EmptyView()
            } else if let channel, !channel.joined, channel.kind == .public {
                Button("Join #\(channel.name ?? "channel")") { Task { try? await session.join(channel) } }
                    .buttonStyle(.glassProminent)
                    .controlSize(.large)
                    .padding(.bottom, 10)
            } else {
                Composer(
                    placeholder: placeholder,
                    channelId: channelId,
                    tray: tray,
                    editing: $editing,
                    send: { body, _, attachments in session.send(body, in: channelId, attachments: attachments) },
                    save: { message, body in Task { await perform { try await session.edit(message, body: body) } } }
                )
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(spacing: 0) {
                ConnectionBanner()
                if homeBot != nil {
                    Picker("View", selection: $showsHome) {
                        Text("Messages").tag(false)
                        Text("Home").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Button {
                    router.sheet = .channelInfo(channelId)
                } label: {
                VStack(spacing: 0) {
                    HStack(spacing: 4) {
                        if channel?.kind == .public { Image(systemName: "number").font(.footnote.weight(.semibold)).foregroundStyle(Color.ocMutedForeground) }
                        if channel?.kind == .private { Image(systemName: "lock").font(.footnote.weight(.semibold)).foregroundStyle(Color.ocMutedForeground) }
                        Text(channel.map { directory.title(of: $0) } ?? "")
                            .font(.headline)
                            .lineLimit(1)
                    }
                    if let subtitle {
                        Text(subtitle).font(.caption).foregroundStyle(Color.ocMutedForeground).lineLimit(1)
                    }
                }
                .foregroundStyle(Color.ocForeground)
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityHint("Shows channel details")
            }
            if let channel {
                ToolbarItem(placement: .topBarTrailing) {
                    ChannelCallButton(channel: channel)
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    if let channel {
                        let favorite = directory.favorite(.channel(channel.id))
                        Button(favorite == nil ? "Add to favorites" : "Remove from favorites", systemImage: favorite == nil ? "star" : "star.slash") {
                            Task { await perform { try await session.toggleFavorite(.channel(channel.id), existing: favorite) } }
                        }
                        if let slug = account.workspaces.value.first(where: { $0.id == session.id })?.slug {
                            Button("Open in browser", systemImage: "safari") {
                                openURL(account.account.server.appending(path: "\(slug)/c/\(channel.id)"))
                            }
                        }
                    }
                } label: {
                    Label("More", systemImage: "ellipsis")
                }
            }
        }
        .toolbar(.hidden, for: .tabBar)
        .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
            Button("OK", role: .cancel) {}
        }
        .onAppear {
            let scope = session.id
            let channelId = channelId
            data.observe(session.store) { db in
                TimelineData(
                    messages: try db.fetch(Message.self, in: scope, .parent(channelId), descending: true, limit: 400).reversed(),
                    drafts: try db.fetch(Draft.self, in: scope, .parent(channelId)),
                    ephemerals: try db.fetch(Ephemeral.self, in: scope, .parent(channelId))
                )
            }
        }
        .task(id: session.generation) {
            do {
                hasOlder = try await session.loadMessages(in: channelId)
            } catch {}
        }
        .task(id: session.generation) { try? await session.loadEphemerals(in: channelId) }
        .task(id: session.generation) { tools = await session.availableTools(.messageAction, channelId: channelId) }
        .onChange(of: data.value.messages.last?.id, initial: true) { markRead() }
        .onChange(of: channel?.unreadCount) { markRead() }
    }

    private var timeline: some View {
        let entries = TimelineEntry.build(messages: data.value.messages, drafts: data.value.drafts, me: session.meId)
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if hasOlder {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .onAppear(perform: loadOlder)
                } else if let channel {
                    ChannelIntro(channel: channel)
                }
                ForEach(entries) { entry in
                    EntryView(entry: entry, actions: actions)
                }
                ForEach(data.value.ephemerals.filter { !$0.isExpired }) { ephemeral in
                    EphemeralRow(ephemeral: ephemeral)
                }
                TypingRow(channelId: channelId)
            }
            .padding(.bottom, 4)
        }
        .defaultScrollAnchor(.top, for: .alignment)
        .defaultScrollAnchor(.bottom, for: .initialOffset)
        .defaultScrollAnchor(.bottom, for: .sizeChanges)
        .scrollDismissesKeyboard(.interactively)
        .background(Color.ocBackground)
    }

    private var canPost: Bool {
        guard let channel else { return false }
        return channel.joined || channel.kind != .public
    }

    private var placeholder: String {
        guard let channel else { return String(localized: "Message") }
        return channel.kind == .direct
            ? String(localized: "Message \(directory.title(of: channel))")
            : String(localized: "Message #\(channel.name ?? "")")
    }

    private var subtitle: String? {
        guard let channel else { return nil }
        if channel.kind == .direct {
            let others = directory.others(in: channel)
            if others.count == 1, let id = others.first {
                if let status = directory.member(id)?.status, !status.text.isEmpty {
                    return [status.emoji, status.text].compactMap { $0 }.joined(separator: " ")
                }
                return session.online.contains(id) ? String(localized: "Active now") : nil
            }
            return String(localized: "\(others.count + 1) people")
        }
        return channel.topic.isEmpty ? nil : channel.topic
    }

    private var actions: MessageActions {
        MessageActions(
            reply: { message in openThread(message.id) },
            edit: { editing = $0 },
            react: { emoji, message in Task { await session.toggleReaction(emoji, on: message) } },
            delete: { message in Task { await perform { try await session.delete(message) } } },
            openThread: { message in openThread(message.id) },
            retry: { session.retry($0) },
            discard: { session.discard($0) },
            tools: tools
        )
    }

    private func openThread(_ root: String) {
        router.openThread(channel: channelId, root: root)
    }

    private func loadOlder() {
        guard !loadingOlder, let oldest = data.value.messages.first else { return }
        loadingOlder = true
        Task {
            defer { loadingOlder = false }
            hasOlder = (try? await session.loadMessages(in: channelId, before: oldest)) ?? false
        }
    }

    private func markRead() {
        guard let channel, channel.joined else { return }
        session.markRead(channel)
    }

    private func perform(_ work: () async throws -> Void) async {
        do {
            try await work()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct ChannelIntro: View {
    var channel: Channel
    @Environment(Directory.self) private var directory

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if channel.kind == .direct {
                ChannelIcon(channel: channel, size: 56)
            } else {
                Image(systemName: channel.kind == .private ? "lock" : "number")
                    .font(.system(size: 24, weight: .semibold))
                    .foregroundStyle(Color.ocMutedForeground)
                    .frame(width: 56, height: 56)
                    .background(Color.ocMuted, in: .rect(cornerRadius: 16, style: .continuous))
            }
            Text(channel.kind == .direct ? directory.title(of: channel) : "#\(channel.name ?? "")")
                .font(.title2.bold())
                .padding(.top, 6)
            Text(channel.kind == .direct ? String(localized: "This is the start of your conversation.") : (channel.topic.isEmpty ? String(localized: "This is the start of the channel.") : channel.topic))
                .font(.subheadline)
                .foregroundStyle(Color.ocMutedForeground)
        }
        .padding(.horizontal, 16)
        .padding(.top, 24)
        .padding(.bottom, 8)
    }
}

struct ThreadView: View {
    var channelId: String
    var rootId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @State private var data = Live(TimelineData())
    @State private var editing: Message?
    @State private var error: String?
    @State private var tools: [AvailableTool] = []
    @State private var tray = AttachmentTray()

    var body: some View {
        let entries = TimelineEntry.build(messages: data.value.messages, drafts: data.value.drafts, me: session.meId, threadRoot: rootId)
        let replies = max(0, entries.count - 1)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(Array(entries.enumerated()), id: \.element.id) { index, entry in
                    EntryView(entry: entry, actions: actions, threadRoot: index == 0)
                    if index == 0 {
                        HStack(spacing: 10) {
                            Text(replies == 1 ? "1 reply" : "\(replies) replies")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(Color.ocMutedForeground)
                            Rectangle().fill(Color.ocBorder).frame(height: 1)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                    }
                }
                ForEach(data.value.ephemerals.filter { !$0.isExpired }) { ephemeral in
                    EphemeralRow(ephemeral: ephemeral)
                }
                TypingRow(channelId: channelId, threadId: rootId)
            }
            .padding(.top, 8)
        }
        .defaultScrollAnchor(.top, for: .alignment)
        .defaultScrollAnchor(.bottom, for: .initialOffset)
        .defaultScrollAnchor(.bottom, for: .sizeChanges)
        .scrollDismissesKeyboard(.interactively)
        .background(Color.ocBackground)
        .modifier(AttachmentDrop(tray: tray))
        .safeAreaInset(edge: .bottom, spacing: 0) {
            Composer(
                placeholder: String(localized: "Reply"),
                channelId: channelId,
                threadId: rootId,
                channelName: directory.channel(channelId).map { $0.kind == .direct ? String(localized: "the conversation") : "#\($0.name ?? "")" },
                tray: tray,
                editing: $editing,
                send: { body, also, attachments in
                    session.send(body, in: channelId, thread: rootId, alsoInChannel: also, attachments: attachments)
                },
                save: { message, body in Task { do { try await session.edit(message, body: body) } catch { self.error = error.localizedDescription } } }
            )
        }
        .navigationTitle("Thread")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
            Button("OK", role: .cancel) {}
        }
        .onAppear {
            let scope = session.id
            let rootId = rootId
            data.observe(session.store) { db in
                TimelineData(
                    messages: try db.fetch(Message.self, in: scope, .thread(rootId)),
                    drafts: try db.fetch(Draft.self, in: scope).filter { $0.threadId == rootId },
                    ephemerals: try db.fetch(Ephemeral.self, in: scope, .thread(rootId))
                )
            }
        }
        .task(id: session.generation) { try? await session.loadThread(rootId) }
        .task(id: session.generation) { tools = await session.availableTools(.messageAction, channelId: channelId) }
    }

    private var actions: MessageActions {
        MessageActions(
            reply: nil,
            edit: { editing = $0 },
            react: { emoji, message in Task { await session.toggleReaction(emoji, on: message) } },
            delete: { message in Task { do { try await session.delete(message) } catch { self.error = error.localizedDescription } } },
            openThread: nil,
            retry: { session.retry($0) },
            discard: { session.discard($0) },
            tools: tools
        )
    }
}
