import AVFoundation
import CallKit
import LiveKit
import OpenCompanyKit
import PushKit

extension CallManager: CXProviderDelegate {
    public nonisolated func providerDidReset(_ provider: CXProvider) {
        MainActor.assumeIsolated {
            ringWatch?.cancel()
            ring = nil
            teardown()
        }
    }

    public nonisolated func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
        nonisolated(unsafe) let action = action
        MainActor.assumeIsolated {
            guard context?.uuid == action.callUUID else {
                action.fail()
                return
            }
            CallManager.configureAudioSession()
            action.fulfill()
            self.provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: nil)
            self.provider.reportCall(with: action.callUUID, updated: titleUpdate())
        }
    }

    public nonisolated func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        nonisolated(unsafe) let action = action
        MainActor.assumeIsolated {
            guard let ring, ring.uuid == action.callUUID else {
                action.fail()
                return
            }
            CallManager.configureAudioSession()
            answer(ring)
            action.fulfill()
        }
    }

    public nonisolated func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        nonisolated(unsafe) let action = action
        MainActor.assumeIsolated {
            if let ring, ring.uuid == action.callUUID {
                ringWatch?.cancel()
                self.ring = nil
                Task { _ = try? await ring.client.send(API.declineCall(ring.callId)) }
            } else if context?.uuid == action.callUUID {
                teardown()
            }
            action.fulfill()
        }
    }

    public nonisolated func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        nonisolated(unsafe) let action = action
        MainActor.assumeIsolated {
            guard context?.uuid == action.callUUID else {
                action.fail()
                return
            }
            applyMicrophone(!action.isMuted)
            action.fulfill()
        }
    }

    public nonisolated func provider(_ provider: CXProvider, perform action: CXSetHeldCallAction) {
        nonisolated(unsafe) let action = action
        MainActor.assumeIsolated {
            guard context?.uuid == action.callUUID else {
                action.fail()
                return
            }
            applyMicrophone(!action.isOnHold && microphoneOn)
            action.fulfill()
        }
    }

    public nonisolated func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        try? AudioManager.shared.setEngineAvailability(.default)
    }

    public nonisolated func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
        try? AudioManager.shared.setEngineAvailability(.none)
    }
}

extension CallManager: PKPushRegistryDelegate {
    public nonisolated func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        let token = pushCredentials.token
        MainActor.assumeIsolated {
            app?.didRegister(voipToken: token)
        }
    }

    public nonisolated func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {}

    public nonisolated func pushRegistry(
        _ registry: PKPushRegistry,
        didReceiveIncomingPushWith payload: PKPushPayload,
        for type: PKPushType,
        completion: @escaping () -> Void
    ) {
        let ciphertext = payload.dictionaryPayload["m"] as? String
        nonisolated(unsafe) let completion = completion
        MainActor.assumeIsolated {
            ringing(ciphertext) { completion() }
        }
    }

    private func ringing(_ ciphertext: String?, completion: @escaping @Sendable () -> Void) {
        let store = AccountStore.shared
        var incoming: Ring?
        if let ciphertext,
           let push = ReceivedPush.open(ciphertext, accounts: store.accounts()),
           case .call(let event) = push.message.event,
           let token = store.token(for: push.account)
        {
            incoming = Ring(
                callId: event.callId,
                uuid: Self.uuid(for: event.callId),
                account: push.account,
                client: APIClient(server: push.account.server, token: token),
                workspaceId: event.workspaceId,
                caller: event.caller
            )
        }
        let uuid = incoming?.uuid ?? UUID()
        let duplicate = ring?.uuid == uuid || context?.uuid == uuid
        let busy = !duplicate && (ring != nil || context != nil)
        let fresh = incoming != nil && !duplicate && !busy
        let refusal: CXCallEndedReason = incoming == nil ? .failed : .unanswered
        if fresh { ring = incoming }
        let update = CXCallUpdate()
        update.localizedCallerName = incoming?.caller.name ?? "opencompany"
        update.remoteHandle = CXHandle(type: .generic, value: incoming?.caller.id ?? uuid.uuidString)
        update.hasVideo = false
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        provider.reportNewIncomingCall(with: uuid, update: update) { [weak self] error in
            completion()
            Task { @MainActor in
                guard let self else { return }
                if error != nil {
                    if fresh, self.ring?.uuid == uuid { self.ring = nil }
                    return
                }
                guard fresh, self.ring?.uuid == uuid else {
                    if !duplicate { self.provider.reportCall(with: uuid, endedAt: .now, reason: refusal) }
                    return
                }
                self.watchRing()
            }
        }
    }

    private func watchRing() {
        guard let ring else { return }
        ringWatch?.cancel()
        ringWatch = Task { [weak self] in
            let deadline = Date.now.addingTimeInterval(45)
            while !Task.isCancelled, Date.now < deadline {
                if let call = try? await ring.client.send(API.call(ring.callId)) {
                    self?.check(ringing: call)
                }
                try? await Task.sleep(for: .seconds(3))
            }
            guard !Task.isCancelled else { return }
            self?.endRing(.unanswered)
        }
    }
}
