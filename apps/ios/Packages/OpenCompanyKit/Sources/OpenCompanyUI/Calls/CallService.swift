import OpenCompanyKit
import SwiftUI

public struct CallVideo: Identifiable {
    public let id: String
    public let track: AnyObject

    public init(id: String, track: AnyObject) {
        self.id = id
        self.track = track
    }
}

public struct CallTile: Identifiable {
    public var id: String
    public var name: String
    public var isLocal: Bool
    public var isBot: Bool
    public var speaking: Bool
    public var muted: Bool
    public var camera: CallVideo?
    public var screen: CallVideo?

    public init(id: String, name: String, isLocal: Bool, isBot: Bool, speaking: Bool, muted: Bool, camera: CallVideo?, screen: CallVideo?) {
        self.id = id
        self.name = name
        self.isLocal = isLocal
        self.isBot = isBot
        self.speaking = speaking
        self.muted = muted
        self.camera = camera
        self.screen = screen
    }
}

public struct CallCaption: Identifiable, Hashable, Sendable {
    public var id: String
    public var speaker: String
    public var text: String

    public init(id: String, speaker: String, text: String) {
        self.id = id
        self.speaker = speaker
        self.text = text
    }
}

public enum CallPhase: Sendable {
    case connecting, calling, live, reconnecting
}

@MainActor
public protocol CallService: AnyObject {
    var activeCallId: String? { get }
    var call: Call? { get }
    var title: String { get }
    var phase: CallPhase { get }
    var meId: String? { get }
    var tiles: [CallTile] { get }
    var captions: [CallCaption] { get }
    var requests: [CallRequest] { get }
    var messages: [Message] { get }
    var microphoneOn: Bool { get }
    var cameraOn: Bool { get }
    var botsSeeVideo: Bool { get }
    var captionsOn: Bool { get set }
    var isExpanded: Bool { get set }
    var notice: String? { get set }
    func start(in channel: Channel, ringing callees: [Member], title: String, session: WorkspaceSession, account: AccountSession) async
    func join(_ call: Call, title: String, session: WorkspaceSession, account: AccountSession) async
    func watch(_ session: WorkspaceSession, account: AccountSession)
    func leave()
    func setMicrophone(_ on: Bool)
    func setCamera(_ on: Bool)
    func flipCamera()
    func showBotsVideo(_ on: Bool)
    func loadMessages() async
    func say(_ text: String) async throws
    func decide(_ request: CallRequest, admit: Bool) async
    func invite(_ bot: Bot) async
    func update(_ seat: Call.Seat, listening: Bool?, muted: Bool?) async
    func remove(_ seat: Call.Seat) async
    func video(_ video: CallVideo, fit: Bool) -> AnyView
    func pictureInPictureSource() -> AnyView
}

extension EnvironmentValues {
    @Entry public var calls: (any CallService)? = nil
}

enum CallOutcome {
    case calling, ringing, live, unanswered, missed, ended

    init(live: Bool, startedBy: String?, joined: [String], direct: Bool, viewer: String) {
        let answered = !direct || joined.contains { $0 != startedBy }
        let mine = startedBy == viewer
        if live {
            self = answered ? .live : mine ? .calling : .ringing
        } else {
            self = answered ? .ended : mine ? .unanswered : .missed
        }
    }

    var headline: String {
        switch self {
        case .calling: String(localized: "Calling…")
        case .ringing: String(localized: "Incoming call")
        case .live: String(localized: "Call in progress")
        case .unanswered: String(localized: "No answer")
        case .missed: String(localized: "Missed call")
        case .ended: String(localized: "Call ended")
        }
    }

    var symbol: String {
        switch self {
        case .calling, .unanswered: "phone.arrow.up.right"
        case .ringing: "phone.arrow.down.left"
        case .missed: "phone.down"
        case .live, .ended: "headphones"
        }
    }

    var isLive: Bool { self == .live || self == .calling || self == .ringing }
}

enum CallFormat {
    static func duration(from start: Date, to end: Date?) -> String {
        let minutes = max(1, Int(((end ?? .now).timeIntervalSince(start) / 60).rounded()))
        return Duration.seconds(minutes * 60).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated, zeroValueUnits: .hide))
    }
}

struct CallCard: View {
    var call: MessageCall
    var message: Message
    @Environment(WorkspaceSession.self) private var session
    @Environment(AccountSession.self) private var account
    @Environment(Directory.self) private var directory
    @Environment(\.calls) private var calls
    @State private var joining = false

    var body: some View {
        let channel = directory.channel(message.channelId)
        let outcome = CallOutcome(
            live: call.isLive,
            startedBy: message.authorId,
            joined: call.participantIds,
            direct: channel?.kind == .direct,
            viewer: session.meId
        )
        let here = calls?.activeCallId == call.id
        HStack(spacing: 12) {
            Image(systemName: outcome.symbol)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(outcome.isLive ? Color.ocSuccess : outcome == .missed ? Color.ocDestructive : Color.ocMutedForeground)
                .frame(width: 40, height: 40)
                .background(
                    (outcome.isLive ? Color.ocSuccess.opacity(0.15) : outcome == .missed ? Color.ocDestructive.opacity(0.1) : Color.ocMuted),
                    in: .circle
                )
            VStack(alignment: .leading, spacing: 2) {
                Text(outcome.headline).font(.subheadline.weight(.semibold)).foregroundStyle(Color.ocForeground)
                HStack(spacing: 6) {
                    if outcome.isLive {
                        TimelineView(.periodic(from: call.startedAt, by: 30)) { _ in
                            Text(CallFormat.duration(from: call.startedAt, to: nil))
                        }
                    } else if outcome == .ended {
                        Text(CallFormat.duration(from: call.startedAt, to: call.endedAt))
                    } else {
                        Text(Format.time(call.startedAt))
                    }
                    if let count = call.messageCount, count > 0 {
                        Text("· \(count) messages")
                    }
                }
                .font(.caption)
                .foregroundStyle(Color.ocMutedForeground)
            }
            Spacer(minLength: 8)
            if !call.participantIds.isEmpty {
                AvatarStack(userIds: Array((call.presentIds ?? call.participantIds).prefix(4)), size: 22)
            }
            if outcome.isLive, let calls, session.callsAvailable {
                if here {
                    Button("Open") { calls.isExpanded = true }
                        .buttonStyle(.bordered)
                        .controlSize(.small)
                } else {
                    Button {
                        join(calls)
                    } label: {
                        if joining { ProgressView().controlSize(.small) } else { Text("Join") }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color.ocSuccess)
                    .controlSize(.small)
                    .disabled(joining)
                }
            }
        }
        .padding(12)
        .frame(maxWidth: 420, alignment: .leading)
        .background(Color.ocMuted.opacity(0.5), in: .rect(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private func join(_ calls: any CallService) {
        joining = true
        Task {
            defer { joining = false }
            guard let full = try? await session.call(call.id) else {
                calls.notice = String(localized: "The call couldn’t be found")
                return
            }
            let title = directory.channel(message.channelId).map { directory.title(of: $0) } ?? String(localized: "Call")
            await calls.join(full, title: title, session: session, account: account)
        }
    }
}

struct ChannelCallButton: View {
    var channel: Channel
    @Environment(WorkspaceSession.self) private var session
    @Environment(AccountSession.self) private var account
    @Environment(Directory.self) private var directory
    @Environment(\.calls) private var calls
    @State private var live = Live<Call?>(nil)
    @State private var starting = false

    private var callees: [Member] {
        guard channel.kind == .direct else { return [] }
        return channel.participantIds
            .filter { $0 != session.meId }
            .compactMap { directory.member($0) }
            .filter { $0.kind == .human }
    }

    var body: some View {
        Group {
            if let calls, session.callsAvailable, channel.joined, !channel.isArchived, channel.kind != .direct || !callees.isEmpty {
                if calls.activeCallId != nil, calls.activeCallId == live.value?.id {
                    Button("Open call", systemImage: "waveform") { calls.isExpanded = true }
                        .tint(Color.ocSuccess)
                } else if let call = live.value {
                    Button {
                        starting = true
                        Task {
                            defer { starting = false }
                            await calls.join(call, title: directory.title(of: channel), session: session, account: account)
                        }
                    } label: {
                        Label("Join call", systemImage: "phone.fill")
                    }
                    .tint(Color.ocSuccess)
                    .disabled(starting)
                } else {
                    Button {
                        starting = true
                        Task {
                            defer { starting = false }
                            await calls.start(in: channel, ringing: callees, title: directory.title(of: channel), session: session, account: account)
                        }
                    } label: {
                        Label("Start a call", systemImage: "headphones")
                    }
                    .disabled(starting || calls.activeCallId != nil)
                }
            }
        }
        .onAppear {
            let scope = session.id
            let channelId = channel.id
            live.observe(session.store) { db in
                try db.fetch(Call.self, in: scope, .parent(channelId)).first { $0.isLive }
            }
        }
    }
}

struct CallsView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(AccountSession.self) private var account
    @Environment(Directory.self) private var directory
    @Environment(\.calls) private var calls
    @State private var recent: [Call] = []
    @State private var loaded = false
    @State private var sharing: URL?
    @State private var creating = false
    @State private var error: String?

    var body: some View {
        let live = recent.filter(\.isLive)
        let past = recent.filter { !$0.isLive }
        List {
            Group {
                if !live.isEmpty {
                    Section {
                        ForEach(live) { call in CallRow(call: call) }
                    } header: {
                        GroupHeading("Live")
                    }
                }
                if !past.isEmpty {
                    Section {
                        ForEach(past) { call in CallRow(call: call) }
                    } header: {
                        GroupHeading("Recent")
                    }
                }
            }
            .listRowBackground(Color.ocBackground)
            .listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if loaded, recent.isEmpty {
                ContentUnavailableView("No calls yet", systemImage: "headphones", description: Text("Start one from a channel or a conversation."))
            } else if !loaded {
                ProgressView()
            }
        }
        .refreshable { await load() }
        .navigationTitle("Calls")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if creating {
                    ProgressView()
                } else {
                    Button("New call link", systemImage: "link.badge.plus", action: createLink)
                }
            }
        }
        .sheet(item: Binding { sharing.map(SharedLink.init) } set: { sharing = $0?.url }) { link in
            CallLinkSheet(url: link.url)
        }
        .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
            Button("OK", role: .cancel) {}
        }
        .task(id: session.generation) { await load() }
    }

    private func load() async {
        recent = (try? await session.recentCalls()) ?? recent
        loaded = true
    }

    private func createLink() {
        creating = true
        Task {
            defer { creating = false }
            do {
                let link = try await session.createCallLink(titled: "")
                sharing = account.account.server.appending(path: "call/\(link.code)")
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

private struct SharedLink: Identifiable {
    var url: URL
    var id: URL { url }
}

private struct CallLinkSheet: View {
    var url: URL
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(spacing: 18) {
                Image(systemName: "link")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(Color.ocMutedForeground)
                    .frame(width: 64, height: 64)
                    .background(Color.ocMuted, in: .circle)
                Text("Anyone with this link can ask to join. You decide who comes in.")
                    .font(.subheadline)
                    .foregroundStyle(Color.ocMutedForeground)
                    .multilineTextAlignment(.center)
                Text(url.absoluteString)
                    .font(.footnote.monospaced())
                    .textSelection(.enabled)
                    .padding(10)
                    .frame(maxWidth: .infinity)
                    .background(Color.ocMuted, in: .rect(cornerRadius: 10, style: .continuous))
                ShareLink(item: url) {
                    Label("Share link", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.ocPrimary)
                .foregroundStyle(Color.ocPrimaryForeground)
                .controlSize(.large)
            }
            .padding(20)
            .navigationTitle("Call link")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }
}

private struct CallRow: View {
    var call: Call
    @Environment(WorkspaceSession.self) private var session
    @Environment(AccountSession.self) private var account
    @Environment(Directory.self) private var directory
    @Environment(\.calls) private var calls

    var body: some View {
        let channel = directory.channel(call.channelId)
        let outcome = CallOutcome(
            live: call.isLive,
            startedBy: call.startedBy,
            joined: call.participants.map(\.userId),
            direct: channel?.kind == .direct,
            viewer: session.meId
        )
        Button {
            guard outcome.isLive, let calls else { return }
            if calls.activeCallId == call.id {
                calls.isExpanded = true
            } else {
                Task { await calls.join(call, title: title(channel), session: session, account: account) }
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: outcome.symbol)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(outcome.isLive ? Color.ocSuccess : outcome == .missed ? Color.ocDestructive : Color.ocMutedForeground)
                    .frame(width: 34, height: 34)
                    .background(Color.ocMuted, in: .circle)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title(channel))
                        .foregroundStyle(outcome == .missed ? Color.ocDestructive : Color.ocForeground)
                        .lineLimit(1)
                    Text(subtitle(outcome))
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                }
                Spacer()
                AvatarStack(userIds: Array(call.participants.filter { !$0.guest }.map(\.userId).prefix(3)), size: 22)
                if outcome.isLive {
                    Text("Join").font(.subheadline.weight(.semibold)).foregroundStyle(Color.ocSuccess)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }

    private func title(_ channel: Channel?) -> String {
        if let title = call.title, !title.isEmpty { return title }
        if let channel { return channel.kind == .direct ? directory.title(of: channel) : "#\(channel.name ?? "")" }
        return String(localized: "Call")
    }

    private func subtitle(_ outcome: CallOutcome) -> String {
        let when = Format.stamp(call.startedAt)
        switch outcome {
        case .live, .calling, .ringing: return "\(outcome.headline) · \(CallFormat.duration(from: call.startedAt, to: nil))"
        case .ended: return "\(when) · \(CallFormat.duration(from: call.startedAt, to: call.endedAt))"
        case .missed, .unanswered: return "\(outcome.headline) · \(when)"
        }
    }
}
