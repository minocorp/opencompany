import Foundation
import Testing
@testable import OpenCompanyKit

struct ModelTests {
    @Test func decodesServerResponses() throws {
        let me = try Fixture.decode(Me.self, "me")
        let workspaces = try Fixture.decode([Workspace].self, "workspaces")
        let members = try Fixture.decode([Member].self, "members")
        let channels = try Fixture.decode([Channel].self, "channels")
        let categories = try Fixture.decode([ChannelCategory].self, "categories")
        let messages = try Fixture.decode([Message].self, "messages")
        let replies = try Fixture.decode([Message].self, "replies")
        let inbox = try Fixture.decode([InboxItem].self, "inbox")
        let teams = try Fixture.decode([Team].self, "teams")
        let labels = try Fixture.decode([IssueLabel].self, "labels")
        let projects = try Fixture.decode([Project].self, "projects")
        let issues = try Fixture.decode([OpenCompanyKit.Issue].self, "issues")
        let activity = try Fixture.decode([IssueActivity].self, "activity")
        let documents = try Fixture.decode([Page].self, "documents")
        let document = try Fixture.decode(Page.self, "document")
        let favorites = try Fixture.decode([Favorite].self, "favorites")

        #expect(me.name == "Alex Kim")
        #expect(workspaces.map(\.slug).sorted() == ["acme", "lab"])
        #expect(members.count == 5)
        #expect(members.first { $0.name == "Sara Lee" }?.handle == "sara")
        #expect(channels.contains { $0.kind == .direct && $0.isUnread })
        #expect(categories.map(\.name) == ["Product"])
        #expect(replies.count == 3)
        #expect(replies.allSatisfy { !$0.showsInChannel })
        #expect(messages.contains { $0.reactions.contains { $0.emoji == "👍" && $0.userIds.count == 2 } })
        #expect(messages.contains { $0.mentions(me.id) })
        #expect(inbox.contains { $0.reason == .mention && $0.message != nil })
        #expect(inbox.contains { $0.reason == .assigned && $0.issue != nil })
        #expect(teams.first?.defaultStatus?.category == .unstarted)
        #expect(labels.count == 3)
        #expect(projects.contains { $0.name == "Mobile app" && $0.scope > 0 })
        #expect(issues.contains { $0.priorityLevel == .urgent })
        #expect(activity.contains { $0.field == .created })
        #expect(documents.count == 3)
        #expect(document.markdown?.contains("# Mobile app plan") == true)
        #expect(favorites.count == 3)
        #expect(favorites.contains { $0.issue != nil })
    }

    @Test func decodesEveryEvent() throws {
        let items = try Fixture.decode([StreamItem].self, "events")
        let events = items.compactMap { item -> WorkspaceEvent? in
            if case .event(let event) = item { return event }
            return nil
        }
        #expect(events.count == items.count)
        #expect(events.map(\.seq) == events.map(\.seq).sorted())
        #expect(events.contains { if case .message = $0.change { true } else { false } })
        #expect(events.contains { if case .issue = $0.change { true } else { false } })
        #expect(events.contains { if case .inbox = $0.change { true } else { false } })
    }

    @Test func decodesSignals() throws {
        let presence = try JSONDecoder.api.decode(StreamItem.self, from: Data(#"{"type":"presence","data":{"online":["a","b"]}}"#.utf8))
        guard case .signal(.presence(let online)) = presence else { Issue.record("Expected presence"); return }
        #expect(online == ["a", "b"])

        let typing = try JSONDecoder.api.decode(
            StreamItem.self,
            from: Data(#"{"type":"typing","data":{"channelId":"c","threadId":null,"userId":"u","status":"Searching docs…"}}"#.utf8)
        )
        guard case .signal(.typing(let typist)) = typing else { Issue.record("Expected typing"); return }
        #expect(typist.status == "Searching docs…")

        let unknown = try JSONDecoder.api.decode(StreamItem.self, from: Data(#"{"type":"future","data":{}}"#.utf8))
        guard case .ignored = unknown else { Issue.record("Expected ignored"); return }
    }

    @Test func toleratesUnknownValues() throws {
        let json = ##"{"id":"s","name":"Review","category":"review","color":"#fff","position":3}"##
        let status = try JSONDecoder.api.decode(IssueStatus.self, from: Data(json.utf8))
        #expect(status.category == .unknown)
        #expect(!status.category.isOpen)
    }

    @Test func roundTripsDates() throws {
        let date = try #require(ServerDate.parse("2026-12-20T15:48:21.602Z"))
        #expect(ServerDate.format(date) == "2026-12-20T15:48:21.602Z")
        #expect(ServerDate.parse("2026-12-20T15:48:21Z") != nil)
    }

    @Test func showsMediaLikeTheWeb() {
        func attachment(_ type: String, width: Int? = nil, height: Int? = nil) -> OpenCompanyKit.Attachment {
            OpenCompanyKit.Attachment(id: "f", name: "file", contentType: type, size: 1, width: width, height: height)
        }
        #expect(attachment("image/jpeg").isImage)
        #expect(attachment("image/jpeg").aspectRatio == nil)
        #expect(attachment("image/png", width: 300, height: 200).aspectRatio == 1.5)
        #expect(!attachment("image/svg+xml").isImage)
        #expect(attachment("video/mp4").isVideo)
        #expect(!attachment("video/webm").isVideo)
        #expect(!attachment("application/pdf").isImage)
    }
}
