import Foundation

extension API {
    public static func bots(_ workspaceId: String) -> Endpoint<[Bot]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/bots")
    }

    public static func resource(_ botId: String, uri: String) -> Endpoint<AppResource> {
        Endpoint(.get, "/api/bots/\(botId)/resources", query: [("uri", uri)])
    }

    public static func tools(
        _ workspaceId: String,
        surface: ToolSurface,
        channelId: String? = nil,
        callId: String? = nil
    ) -> Endpoint<[AvailableTool]> {
        Endpoint(
            .get,
            "/api/workspaces/\(workspaceId)/tools",
            query: [("surface", surface.rawValue), ("channelId", channelId), ("callId", callId)]
        )
    }

    public static func invoke(
        _ botId: String,
        tool: String,
        surface: ToolSurface,
        arguments: [String: JSONValue] = [:],
        context: ToolContext
    ) -> Endpoint<ToolOutcome> {
        struct Body: Encodable {
            var surface: ToolSurface
            var arguments: [String: JSONValue]
            var context: ToolContext
        }
        let path = tool.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? tool
        return Endpoint(
            .post,
            "/api/bots/\(botId)/tools/\(path)/calls",
            body: Body(surface: surface, arguments: arguments, context: context)
        )
    }

    public static func ephemerals(_ channelId: String) -> Endpoint<[Ephemeral]> {
        Endpoint(.get, "/api/channels/\(channelId)/ephemerals")
    }

    public static func dismiss(_ ephemeralId: String) -> Endpoint<Empty> {
        Endpoint(.delete, "/api/ephemerals/\(ephemeralId)")
    }
}
