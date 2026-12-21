import AVFoundation
import CallKit
import CryptoKit
import LiveKit
import OpenCompanyKit
import OpenCompanyUI
import PushKit
import SwiftUI

@MainActor
@Observable
public final class CallManager: NSObject, CallService {
    public static let shared = CallManager()

    struct Context {
        let callId: String
        let uuid: UUID
        let account: Account
        let client: APIClient
        let workspaceId: String
        let outgoing: Bool
        var callees: [Member]
    }

    struct Ring {
        let callId: String
        let uuid: UUID
        let account: Account
        let client: APIClient
        let workspaceId: String
        let caller: PushPerson
    }

    public private(set) var activeCallId: String?
    public private(set) var call: Call?
    public private(set) var title = ""
    public private(set) var phase = CallPhase.connecting
    public private(set) var meId: String?
    public private(set) var tiles: [CallTile] = []
    public private(set) var captions: [CallCaption] = []
    public private(set) var requests: [CallRequest] = []
    public private(set) var messages: [Message] = []
    public private(set) var microphoneOn = true
    public private(set) var cameraOn = false
    public private(set) var botsSeeVideo = false
    public var captionsOn = false
    public var isExpanded = false
    public var notice: String?

    @ObservationIgnored weak var app: AppModel?
    @ObservationIgnored var context: Context?
    @ObservationIgnored var ring: Ring?
    @ObservationIgnored var room: Room?
    @ObservationIgnored var observer: RoomObserver?
    @ObservationIgnored var system = true
    @ObservationIgnored let provider: CXProvider
    @ObservationIgnored let controller = CXCallController()
    @ObservationIgnored var registry: PKPushRegistry?
    @ObservationIgnored weak var watched: WorkspaceSession?
    @ObservationIgnored var ringWatch: Task<Void, Never>?
    @ObservationIgnored var callingTimeout: Task<Void, Never>?
    @ObservationIgnored var noticeExpiry: Task<Void, Never>?
    @ObservationIgnored var captionExpiry: [String: Task<Void, Never>] = [:]
    @ObservationIgnored var declined: Set<String> = []
    @ObservationIgnored lazy var pictureInPicture = PictureInPicture(manager: self)

    override init() {
        let configuration = CXProviderConfiguration()
        configuration.supportsVideo = true
        configuration.maximumCallGroups = 1
        configuration.maximumCallsPerCallGroup = 1
        configuration.supportedHandleTypes = [.generic]
        configuration.includesCallsInRecents = false
        provider = CXProvider(configuration: configuration)
        super.init()
        provider.setDelegate(self, queue: nil)
        AudioManager.shared.audioSession.isAutomaticConfigurationEnabled = false
        try? AudioManager.shared.setEngineAvailability(.none)
    }

    public func activate(_ app: AppModel) {
        self.app = app
        app.calls = self
        let registry = PKPushRegistry(queue: .main)
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]
        self.registry = registry
    }

    public func watch(_ session: WorkspaceSession, account: AccountSession) {
        watched = session
        let workspaceId = session.id
        session.onCall = { [weak self] signal in
            self?.receive(signal, in: workspaceId)
        }
    }

    public func start(in channel: Channel, ringing callees: [Member], title: String, session: WorkspaceSession, account: AccountSession) async {
        guard activeCallId == nil else {
            isExpanded = true
            return
        }
        do {
            let call = try await session.startCall(in: channel.id)
            await begin(call, title: title, callees: callees, outgoing: true, session: session, account: account)
        } catch {
            show(String(localized: "Couldn’t start the call"))
        }
    }

    public func join(_ call: Call, title: String, session: WorkspaceSession, account: AccountSession) async {
        if activeCallId == call.id {
            isExpanded = true
            return
        }
        guard activeCallId == nil else {
            show(String(localized: "Leave your current call first"))
            return
        }
        await begin(call, title: title, callees: [], outgoing: false, session: session, account: account)
    }

    public func leave() {
        guard let context else { return }
        guard system else {
            teardown()
            return
        }
        Task {
            do {
                try await controller.request(CXTransaction(action: CXEndCallAction(call: context.uuid)))
            } catch {
                teardown()
            }
        }
    }

    public func setMicrophone(_ on: Bool) {
        guard let context else { return }
        guard system else {
            applyMicrophone(on)
            return
        }
        Task {
            do {
                try await controller.request(CXTransaction(action: CXSetMutedCallAction(call: context.uuid, muted: !on)))
            } catch {
                applyMicrophone(on)
            }
        }
    }

    public func setCamera(_ on: Bool) {
        guard let room else { return }
        cameraOn = on
        Task {
            do {
                try await room.localParticipant.setCamera(enabled: on, captureOptions: CameraCaptureOptions(position: .front))
                if on, let context { provider.reportCall(with: context.uuid, updated: videoUpdate(true)) }
            } catch {
                cameraOn = false
                show(String(localized: "Couldn’t turn on the camera"))
            }
            refresh()
        }
    }

    public func flipCamera() {
        guard let track = room?.localParticipant.firstCameraVideoTrack as? LocalVideoTrack,
              let capturer = track.capturer as? CameraCapturer
        else { return }
        Task { _ = try? await capturer.switchCameraPosition() }
    }

    public func showBotsVideo(_ on: Bool) {
        botsSeeVideo = on
        applyPrivacy()
    }

    public func loadMessages() async {
        guard let context else { return }
        guard let list = try? await context.client.send(API.callMessages(context.callId)), self.context?.callId == context.callId else { return }
        messages = list
    }

    public func say(_ text: String) async throws {
        guard let context else { return }
        let message = try await context.client.send(API.sendCallMessage(context.callId, body: text))
        if !messages.contains(where: { $0.id == message.id }) { messages.append(message) }
    }

    public func decide(_ request: CallRequest, admit: Bool) async {
        guard let context else { return }
        do {
            try await context.client.send(API.decide(request.id, admit: admit))
            requests.removeAll { $0.id == request.id }
        } catch {
            show(String(localized: "Couldn’t answer \(request.name)"))
        }
    }

    public func invite(_ bot: Bot) async {
        guard let context else { return }
        do {
            let invitation = try await context.client.send(API.inviteBot(bot.id, to: context.callId))
            switch invitation.status {
            case .accepted: show(String(localized: "\(bot.name) is joining"))
            case .declined: show(String(localized: "\(bot.name) can’t join right now"))
            case .unavailable: show(String(localized: "\(bot.name) didn’t answer. It may be offline."))
            }
        } catch {
            show(String(localized: "Couldn’t invite \(bot.name)"))
        }
        await refreshCall()
    }

    public func update(_ seat: Call.Seat, listening: Bool?, muted: Bool?) async {
        guard let context else { return }
        do {
            try await context.client.send(API.updateBot(seat.botId, in: context.callId, listening: listening, muted: muted))
        } catch {
            show(String(localized: "Couldn’t change \(seat.name)"))
        }
        await refreshCall()
    }

    public func remove(_ seat: Call.Seat) async {
        guard let context else { return }
        do {
            try await context.client.send(API.removeBot(seat.botId, from: context.callId))
            show(String(localized: "\(seat.name) left the call"))
        } catch {
            show(String(localized: "Couldn’t remove \(seat.name)"))
        }
        await refreshCall()
    }

    public func video(_ video: CallVideo, fit: Bool) -> AnyView {
        guard let track = video.track as? VideoTrack else { return AnyView(Color.clear) }
        return AnyView(SwiftUIVideoView(track, layoutMode: fit ? .fit : .fill))
    }

    public func pictureInPictureSource() -> AnyView {
        AnyView(PictureInPictureSource(pictureInPicture: pictureInPicture))
    }

    func show(_ text: String) {
        notice = text
        noticeExpiry?.cancel()
        noticeExpiry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(5))
            guard !Task.isCancelled, self?.notice == text else { return }
            self?.notice = nil
        }
    }

    private func begin(_ call: Call, title: String, callees: [Member], outgoing: Bool, session: WorkspaceSession, account: AccountSession) async {
        let context = Context(
            callId: call.id,
            uuid: Self.uuid(for: call.id),
            account: account.account,
            client: session.client,
            workspaceId: session.id,
            outgoing: outgoing,
            callees: callees
        )
        self.context = context
        self.call = call
        self.title = title
        activeCallId = call.id
        meId = account.account.userId
        phase = .connecting
        isExpanded = true
        microphoneOn = await AVAudioApplication.requestRecordPermission()
        watch(session, account: account)
        system = await requestSystemCall(CXStartCallAction(call: context.uuid, handle: CXHandle(type: .generic, value: call.id)))
        if !system {
            Self.configureAudioSession()
            try? AVAudioSession.sharedInstance().setActive(true)
            try? AudioManager.shared.setEngineAvailability(.default)
        }
        await connect()
    }

    private func requestSystemCall(_ action: CXStartCallAction) async -> Bool {
        #if targetEnvironment(simulator)
        false
        #else
        (try? await controller.request(CXTransaction(action: action))) != nil
        #endif
    }

    func answer(_ ring: Ring) {
        ringWatch?.cancel()
        self.ring = nil
        context = Context(
            callId: ring.callId,
            uuid: ring.uuid,
            account: ring.account,
            client: ring.client,
            workspaceId: ring.workspaceId,
            outgoing: false,
            callees: []
        )
        system = true
        activeCallId = ring.callId
        title = ring.caller.name
        meId = ring.account.userId
        phase = .connecting
        isExpanded = true
        microphoneOn = AVAudioApplication.shared.recordPermission != .denied
        app?.focus(account: ring.account.id, workspace: ring.workspaceId)
        Task {
            await refreshCall()
            await connect()
        }
    }

    private func connect() async {
        guard let context else { return }
        do {
            let grant = try await context.client.send(API.joinCall(context.callId))
            guard self.context?.callId == context.callId else { return }
            let observer = RoomObserver { [weak self] change in
                Task { @MainActor in self?.apply(change) }
            }
            let room = Room(
                delegate: observer,
                roomOptions: RoomOptions(
                    defaultCameraCaptureOptions: CameraCaptureOptions(position: .front),
                    adaptiveStream: true,
                    dynacast: true
                )
            )
            self.observer = observer
            self.room = room
            try await room.registerTextStreamHandler(for: "lk.transcription") { [weak self] reader, identity in
                await self?.caption(reader, from: identity.stringValue)
            }
            try await room.connect(url: grant.url, token: grant.token)
            guard self.room === room else {
                await room.disconnect()
                return
            }
            if microphoneOn { _ = try? await room.localParticipant.setMicrophone(enabled: true) }
            if system {
                provider.reportCall(with: context.uuid, updated: titleUpdate())
                if context.outgoing { provider.reportOutgoingCall(with: context.uuid, connectedAt: .now) }
            }
            refresh()
            applyPrivacy()
            await refreshCall()
            await loadRequests()
            await loadMessages()
        } catch {
            guard self.context?.callId == context.callId else { return }
            end(reason: .failed, notice: String(localized: "Couldn’t join the call"))
        }
    }

    func apply(_ change: RoomObserver.Change) {
        guard let room else { return }
        switch change {
        case .participants:
            refresh()
            applyPrivacy()
            Task { await refreshCall() }
        case .tracks:
            refresh()
            applyPrivacy()
        case .speaking:
            refresh()
        case .connection:
            updatePhase()
        case .disconnected:
            guard room.connectionState == .disconnected else { return }
            end(reason: .remoteEnded, notice: String(localized: "The call ended"))
        case .data(let topic):
            if topic == "chat" { Task { await loadMessages() } }
            if topic == "requests" {
                Task {
                    await loadRequests()
                    await refreshCall()
                }
            }
        }
    }

    func refresh() {
        guard let room else {
            tiles = []
            return
        }
        let remotes = room.remoteParticipants.values.sorted {
            ($0.joinedAt ?? .distantPast) < ($1.joinedAt ?? .distantPast)
        }
        tiles = [tile(for: room.localParticipant, isLocal: true)] + remotes.map { tile(for: $0, isLocal: false) }
        if let context, !context.callees.isEmpty {
            let callees = Set(context.callees.map(\.userId))
            if remotes.contains(where: { $0.identity.map { callees.contains($0.stringValue) } ?? false }) {
                self.context?.callees = []
                callingTimeout?.cancel()
            }
        }
        updatePhase()
        pictureInPicture.update()
    }

    private func tile(for participant: Participant, isLocal: Bool) -> CallTile {
        let id = participant.identity?.stringValue ?? ""
        let person = call?.participants.first { $0.userId == id }
        return CallTile(
            id: id,
            name: person?.name ?? participant.name ?? "",
            isLocal: isLocal,
            isBot: person?.bot ?? (participant.kind == .agent),
            speaking: participant.isSpeaking,
            muted: !participant.isMicrophoneEnabled(),
            camera: participant.firstCameraVideoTrack.map { CallVideo(id: $0.sid?.stringValue ?? "\(id).camera", track: $0) },
            screen: participant.firstScreenShareVideoTrack.map { CallVideo(id: $0.sid?.stringValue ?? "\(id).screen", track: $0) }
        )
    }

    private func updatePhase() {
        guard let room, let context else { return }
        switch room.connectionState {
        case .reconnecting:
            phase = .reconnecting
        case .connected:
            if context.outgoing, !context.callees.isEmpty {
                if phase != .calling { startCallingTimeout() }
                phase = .calling
            } else {
                phase = .live
            }
        default:
            phase = .connecting
        }
    }

    private func startCallingTimeout() {
        callingTimeout?.cancel()
        callingTimeout = Task { [weak self] in
            try? await Task.sleep(for: .seconds(30))
            guard !Task.isCancelled, let self, self.phase == .calling else { return }
            self.end(reason: .unanswered, notice: String(localized: "No answer"))
        }
    }

    private func applyPrivacy() {
        guard let room, let call else { return }
        let people = Set(call.participants.filter { !$0.bot }.map(\.userId))
        let remotes = Array(room.remoteParticipants.values)
        let local = room.localParticipant
        let strangers = remotes.filter { !people.contains($0.identity?.stringValue ?? "") }
        if strangers.isEmpty {
            Task { try? await local.setTrackSubscriptionPermissions(allParticipantsAllowed: true) }
            return
        }
        let shown = botsSeeVideo
        let shared = local.trackPublications.values
            .filter { shown || $0.source == .microphone }
            .map(\.sid.stringValue)
        let permissions = remotes.compactMap { remote -> ParticipantTrackPermission? in
            guard let sid = remote.sid?.stringValue else { return nil }
            let trusted = people.contains(remote.identity?.stringValue ?? "")
            return ParticipantTrackPermission(participantSid: sid, allTracksAllowed: trusted, allowedTrackSids: trusted ? [] : shared)
        }
        Task { try? await local.setTrackSubscriptionPermissions(allParticipantsAllowed: false, trackPermissions: permissions) }
    }

    func applyMicrophone(_ on: Bool) {
        microphoneOn = on
        guard let room else { return }
        Task {
            if on, AVAudioApplication.shared.recordPermission == .denied {
                microphoneOn = false
                show(String(localized: "Allow microphone access in Settings to talk"))
                return
            }
            _ = try? await room.localParticipant.setMicrophone(enabled: on)
            refresh()
        }
    }

    func refreshCall() async {
        guard let context else { return }
        let fetched: Call?
        if let watched, watched.id == context.workspaceId {
            fetched = try? await watched.call(context.callId)
        } else {
            fetched = try? await context.client.send(API.call(context.callId))
        }
        guard let fetched, self.context?.callId == fetched.id else { return }
        adopt(fetched)
    }

    private func adopt(_ fetched: Call) {
        call = fetched
        guard fetched.isLive else {
            end(reason: .remoteEnded, notice: String(localized: "The call ended"))
            return
        }
        if let context, !context.callees.isEmpty {
            let callees = Set(context.callees.map(\.userId))
            if fetched.participants.contains(where: { callees.contains($0.userId) }) {
                self.context?.callees = []
                callingTimeout?.cancel()
                updatePhase()
            }
        }
        if let title = fetched.title, !title.isEmpty { self.title = title }
        refresh()
        applyPrivacy()
    }

    private func loadRequests() async {
        guard let context else { return }
        guard let list = try? await context.client.send(API.callRequests(context.callId)), self.context?.callId == context.callId else { return }
        requests = list
    }

    private func receive(_ signal: WorkspaceSession.CallSignal, in workspaceId: String) {
        switch signal {
        case .changed(let changed):
            if changed.id == context?.callId { adopt(changed) }
            if changed.id == ring?.callId { check(ringing: changed) }
        case .declined(let callId, let userId):
            if let ring, ring.callId == callId, userId == ring.account.userId {
                endRing(.declinedElsewhere)
            }
            guard let context, context.callId == callId, context.outgoing,
                  let callee = context.callees.first(where: { $0.userId == userId })
            else { return }
            declined.insert(userId)
            if context.callees.allSatisfy({ declined.contains($0.userId) }) {
                let text = context.callees.count == 1
                    ? String(localized: "\(callee.name) declined the call")
                    : String(localized: "Everyone declined the call")
                end(reason: .remoteEnded, notice: text)
            } else {
                show(String(localized: "\(callee.name) declined the call"))
            }
        case .knocked:
            guard context?.workspaceId == workspaceId else { return }
            Task { await loadRequests() }
        }
    }

    func check(ringing changed: Call) {
        guard let ring, ring.callId == changed.id else { return }
        if !changed.isLive {
            endRing(.remoteEnded)
        } else if changed.present.contains(where: { $0.userId == ring.account.userId }) {
            endRing(.answeredElsewhere)
        }
    }

    func endRing(_ reason: CXCallEndedReason) {
        guard let ring else { return }
        ringWatch?.cancel()
        self.ring = nil
        provider.reportCall(with: ring.uuid, endedAt: .now, reason: reason)
    }

    func end(reason: CXCallEndedReason, notice: String? = nil) {
        guard let context else { return }
        if system { provider.reportCall(with: context.uuid, endedAt: .now, reason: reason) }
        teardown()
        if let notice { show(notice) }
    }

    func teardown() {
        let room = self.room
        self.room = nil
        observer = nil
        context = nil
        activeCallId = nil
        call = nil
        tiles = []
        captions = []
        requests = []
        messages = []
        declined = []
        isExpanded = false
        cameraOn = false
        microphoneOn = true
        botsSeeVideo = false
        captionsOn = false
        phase = .connecting
        callingTimeout?.cancel()
        captionExpiry.values.forEach { $0.cancel() }
        captionExpiry = [:]
        pictureInPicture.stop()
        let usedSystem = system
        Task {
            await room?.disconnect()
            try? AudioManager.shared.setEngineAvailability(.none)
            if !usedSystem { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
        }
    }

    private func caption(_ reader: TextStreamReader, from identity: String) async {
        let info = reader.info
        let id = info.attributes["lk.segment_id"] ?? info.id
        let speaker = speakerName(track: info.attributes["lk.transcribed_track_id"], fallback: identity)
        var text = ""
        do {
            for try await chunk in reader {
                text += chunk
                show(caption: CallCaption(id: id, speaker: speaker, text: text.trimmingCharacters(in: .whitespacesAndNewlines)))
            }
        } catch {}
    }

    private func speakerName(track: String?, fallback: String) -> String {
        var identity = fallback
        if let track, let room {
            let everyone: [Participant] = [room.localParticipant] + Array(room.remoteParticipants.values)
            if let owner = everyone.first(where: { participant in
                participant.trackPublications.keys.contains { $0.stringValue == track }
            }) {
                identity = owner.identity?.stringValue ?? fallback
            }
        }
        return call?.participants.first { $0.userId == identity }?.name ?? String(localized: "Someone")
    }

    private func show(caption: CallCaption) {
        guard !caption.text.isEmpty else { return }
        if let index = captions.firstIndex(where: { $0.id == caption.id }) {
            captions[index] = caption
        } else {
            captions.append(caption)
            if captions.count > 3 { captions.removeFirst(captions.count - 3) }
        }
        captionExpiry[caption.id]?.cancel()
        captionExpiry[caption.id] = Task { [weak self] in
            try? await Task.sleep(for: .seconds(6))
            guard !Task.isCancelled else { return }
            self?.captions.removeAll { $0.id == caption.id }
            self?.captionExpiry[caption.id] = nil
        }
    }

    func titleUpdate() -> CXCallUpdate {
        let update = CXCallUpdate()
        update.localizedCallerName = title
        update.hasVideo = cameraOn
        return update
    }

    private func videoUpdate(_ on: Bool) -> CXCallUpdate {
        let update = titleUpdate()
        update.hasVideo = on
        return update
    }

    static func configureAudioSession() {
        try? AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetoothHFP])
    }

    static func uuid(for callId: String) -> UUID {
        var bytes = Array(SHA256.hash(data: Data(callId.utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x50
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        return UUID(uuid: (
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
            bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]
        ))
    }
}
