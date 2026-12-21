import Foundation

extension WorkspaceSession {
    public func loadEphemerals(in channelId: String) async throws {
        let scope = id
        let list = try await client.send(API.ephemerals(channelId)).filter { !$0.isExpired }
        await enqueue { db in
            try db.replace(list, in: scope) { $0.channelId == channelId }
        }.value
    }

    public func dismiss(_ ephemeral: Ephemeral) async {
        let scope = id
        await enqueue { db in try db.remove(Ephemeral.self, keys: [ephemeral.id], in: scope) }.value
        _ = try? await client.send(API.dismiss(ephemeral.id))
    }

    public func availableTools(_ surface: ToolSurface, channelId: String? = nil) async -> [AvailableTool] {
        let key = "\(surface.rawValue):\(channelId ?? "")"
        if let cached = tools[key], Date.now.timeIntervalSince(cached.loadedAt) < 60 { return cached.tools }
        guard let list = try? await client.send(API.tools(id, surface: surface, channelId: channelId)) else {
            return tools[key]?.tools ?? []
        }
        tools[key] = (.now, list)
        return list
    }

    public func invoke(
        _ tool: String,
        of botId: String,
        surface: ToolSurface,
        arguments: [String: JSONValue] = [:],
        context: ToolContext
    ) async throws -> ToolOutcome {
        try await client.send(API.invoke(botId, tool: tool, surface: surface, arguments: arguments, context: context))
    }

    public func resource(_ uri: String, of botId: String) async throws -> AppResource {
        let key = "\(botId) \(uri)"
        if let cached = resources[key] { return cached }
        let resource = try await client.send(API.resource(botId, uri: uri))
        resources[key] = resource
        return resource
    }
}
