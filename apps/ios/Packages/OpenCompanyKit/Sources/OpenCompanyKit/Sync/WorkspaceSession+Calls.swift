import Foundation

extension WorkspaceSession {
    func refreshCall(_ callId: String) async {
        let scope = id
        guard let call = try? await client.send(API.call(callId)) else { return }
        await enqueue { db in try db.save(call, in: scope) }.value
        onCall(.changed(call))
    }

    public func call(_ callId: String) async throws -> Call {
        let scope = id
        let call = try await client.send(API.call(callId))
        await enqueue { db in try db.save(call, in: scope) }.value
        return call
    }

    public func startCall(in channelId: String) async throws -> Call {
        let scope = id
        let call = try await client.send(API.startCall(in: channelId))
        await enqueue { db in try db.save(call, in: scope) }.value
        return call
    }

    public func join(_ call: Call) async throws -> CallGrant {
        try await client.send(API.joinCall(call.id))
    }

    public func decline(_ callId: String) async {
        _ = try? await client.send(API.declineCall(callId))
    }

    public func recentCalls() async throws -> [Call] {
        let scope = id
        let calls = try await client.send(API.recentCalls(scope))
        await enqueue { db in try db.save(calls, in: scope) }.value
        return calls
    }

    public func chat(in callId: String) async throws -> [Message] {
        try await client.send(API.callMessages(callId))
    }

    public func say(_ text: String, in callId: String) async throws -> Message {
        try await client.send(API.sendCallMessage(callId, body: text))
    }

    public func requests(for callId: String) async throws -> [CallRequest] {
        try await client.send(API.callRequests(callId))
    }

    public func decide(_ request: CallRequest, admit: Bool) async throws {
        try await client.send(API.decide(request.id, admit: admit))
    }

    public func invite(_ botId: String, to callId: String) async throws -> CallInvitation.Status {
        let invitation = try await client.send(API.inviteBot(botId, to: callId))
        await refreshCall(callId)
        return invitation.status
    }

    public func update(_ botId: String, in callId: String, listening: Bool? = nil, muted: Bool? = nil) async throws {
        try await client.send(API.updateBot(botId, in: callId, listening: listening, muted: muted))
        await refreshCall(callId)
    }

    public func remove(_ botId: String, from callId: String) async throws {
        try await client.send(API.removeBot(botId, from: callId))
        await refreshCall(callId)
    }

    public func createCallLink(titled title: String) async throws -> CallLink {
        try await client.send(API.createCallLink(id, title: title))
    }
}
