import Foundation

extension API {
    public static let callsAvailable = Endpoint<CallsAvailability>(.get, "/api/calls/available")

    public static func activeCalls(_ workspaceId: String) -> Endpoint<[Call]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/calls")
    }

    public static func recentCalls(_ workspaceId: String) -> Endpoint<[Call]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/calls/recent")
    }

    public static func call(_ callId: String) -> Endpoint<Call> {
        Endpoint(.get, "/api/calls/\(callId)")
    }

    public static func startCall(in channelId: String) -> Endpoint<Call> {
        Endpoint(.post, "/api/channels/\(channelId)/calls")
    }

    public static func joinCall(_ callId: String) -> Endpoint<CallGrant> {
        Endpoint(.post, "/api/calls/\(callId)/join")
    }

    public static func declineCall(_ callId: String) -> Endpoint<Empty> {
        Endpoint(.post, "/api/calls/\(callId)/decline")
    }

    public static func callMessages(_ callId: String) -> Endpoint<[Message]> {
        Endpoint(.get, "/api/calls/\(callId)/messages")
    }

    public static func sendCallMessage(_ callId: String, body: String) -> Endpoint<Message> {
        Endpoint(.post, "/api/calls/\(callId)/messages", body: ["body": body])
    }

    public static func callRequests(_ callId: String) -> Endpoint<[CallRequest]> {
        Endpoint(.get, "/api/calls/\(callId)/requests")
    }

    public static func decide(_ requestId: String, admit: Bool) -> Endpoint<Empty> {
        Endpoint(.post, "/api/call-requests/\(requestId)/decide", body: ["admit": admit])
    }

    public static func inviteBot(_ botId: String, to callId: String) -> Endpoint<CallInvitation> {
        Endpoint(.post, "/api/calls/\(callId)/bots", body: ["botId": botId])
    }

    public static func updateBot(_ botId: String, in callId: String, listening: Bool? = nil, muted: Bool? = nil) -> Endpoint<Empty> {
        struct Body: Encodable {
            var listening: Bool?
            var muted: Bool?
        }
        return Endpoint(.patch, "/api/calls/\(callId)/bots/\(botId)", body: Body(listening: listening, muted: muted))
    }

    public static func removeBot(_ botId: String, from callId: String) -> Endpoint<Empty> {
        Endpoint(.delete, "/api/calls/\(callId)/bots/\(botId)")
    }

    public static func createCallLink(_ workspaceId: String, title: String) -> Endpoint<CallLink> {
        struct Body: Encodable {
            var title: String
            var guestsAllowed: Bool
        }
        return Endpoint(.post, "/api/workspaces/\(workspaceId)/call-links", body: Body(title: title, guestsAllowed: true))
    }
}
