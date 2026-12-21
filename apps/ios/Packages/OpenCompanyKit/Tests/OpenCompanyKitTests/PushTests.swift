import Foundation
import Testing
@testable import OpenCompanyKit

struct PushTests {
    private func message(_ json: String) throws -> PushMessage {
        try JSONDecoder.api.decode(PushMessage.self, from: Data(json.utf8))
    }

    @Test func presentsChannelMessages() throws {
        let push = try message("""
            {"title":"#desk","body":"Mina: ship it","url":"/acme","tag":"c1","badge":4,
             "event":{"type":"message","workspaceId":"w","channelId":"c1","threadId":null,"messageId":"m",
                      "author":{"id":"u","name":"Mina"},"channel":{"name":"desk","kind":"public"},"preview":"ship it"}}
            """)
        #expect(push.badge == 4)
        let presentation = PushPresentation(push)
        #expect(presentation.title == "#desk")
        #expect(presentation.body == "Mina: ship it")
        #expect(presentation.thread == "c1")
        #expect(presentation.category == .message)
        #expect(presentation.sender?.name == "Mina")
    }

    @Test func presentsDirectMessagesAndAssignments() throws {
        let direct = PushPresentation(try message("""
            {"title":"Mina","body":"hi","event":{"type":"message","workspaceId":"w","channelId":"d","threadId":"t","messageId":"m",
             "author":{"id":"u","name":"Mina"},"channel":{"name":null,"kind":"direct"},"preview":"hi"}}
            """))
        #expect(direct.title == "Mina")
        #expect(direct.body == "hi")
        #expect(direct.thread == "t")
        let assignment = PushPresentation(try message("""
            {"title":"x","body":"y","event":{"type":"assignment","workspaceId":"w","issueId":"i","identifier":"ENG-4",
             "title":"Fix login","actor":{"id":"u","name":"Sam"}}}
            """))
        #expect(assignment.title == "ENG-4 Fix login")
        #expect(assignment.body == "Sam assigned this to you")
        #expect(assignment.category == .issue)
    }

    @Test func keepsServerTextForOldServersAndUnknownEvents() throws {
        let old = PushPresentation(try message(##"{"title":"#desk","body":"Mina: hi","tag":"x"}"##))
        #expect(old.title == "#desk")
        #expect(old.body == "Mina: hi")
        #expect(old.thread == "x")
        #expect(old.category == nil)
        let future = try message(#"{"title":"t","body":"b","event":{"type":"poll"}}"#)
        #expect(future.event == .unknown)
        let broken = try message(#"{"title":"t","body":"b","event":{"type":"message"}}"#)
        #expect(broken.event == nil)
    }

    @Test func carriesReplyTargetsThroughUserInfo() throws {
        let account = Account(server: URL(string: "https://work.example.com")!, user: AppSession.User(id: "me", name: "Me"))
        let push = ReceivedPush(account: account, message: try message("""
            {"title":"t","body":"b","url":"/acme/c/c1","event":{"type":"message","workspaceId":"w","channelId":"c1","threadId":"t1",
             "messageId":"m1","author":{"id":"u","name":"Mina"},"channel":{"name":"desk","kind":"public"},"preview":"hi"}}
            """))
        let target = PushTarget(push)
        let restored = try #require(PushTarget(userInfo: target.userInfo))
        #expect(restored == target)
        #expect(restored.channelId == "c1")
        #expect(restored.threadId == "t1")
        #expect(restored.messageId == "m1")
        #expect(restored.link?.absoluteString == "https://work.example.com/acme/c/c1")
        #expect(PushTarget(userInfo: ["url": "x"]) == nil)
    }
}
