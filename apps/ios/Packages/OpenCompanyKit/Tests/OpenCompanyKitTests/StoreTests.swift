import Foundation
import GRDB
import Testing
@testable import OpenCompanyKit

struct StoreTests {
    @Test func replacesListsWithinScope() async throws {
        let store = try Store()
        let channels = try Fixture.decode([Channel].self, "channels")
        try await store.write { db in
            try db.replace(channels, in: "w1")
            try db.replace(channels, in: "w2")
            try db.replace(Array(channels.prefix(2)), in: "w1")
        }
        let first = try await store.read { db in try db.fetch(Channel.self, in: "w1") }
        let second = try await store.read { db in try db.fetch(Channel.self, in: "w2") }
        #expect(first.count == 2)
        #expect(second.count == channels.count)
    }

    @Test func ordersAndFiltersMessages() async throws {
        let store = try Store()
        let messages = try Fixture.decode([Message].self, "messages")
        let replies = try Fixture.decode([Message].self, "replies")
        let root = try #require(messages.first { $0.replyCount > 0 })
        try await store.write { db in try db.save(messages + replies, in: "w") }
        let timeline = try await store.read { db in try db.fetch(Message.self, in: "w", .parent(root.channelId)) }
        #expect(timeline.map(\.id) == messages.map(\.id).reversed())
        let thread = try await store.read { db in try db.fetch(Message.self, in: "w", .thread(root.id)) }
        #expect(thread.first?.id == root.id)
        #expect(thread.count == replies.count + 1)
        let latest = try await store.read { db in try db.fetch(Message.self, in: "w", .parent(root.channelId), descending: true, limit: 2) }
        #expect(latest.map(\.id) == Array(messages.prefix(2)).map(\.id))
    }

    @Test func updatesInPlace() async throws {
        let store = try Store()
        let issue = try #require(try Fixture.decode([OpenCompanyKit.Issue].self, "issues").first)
        try await store.write { db in
            try db.save(issue, in: "w")
            try db.update(OpenCompanyKit.Issue.self, key: issue.id, in: "w") { $0.title = "Renamed" }
        }
        let saved = try await store.read { db in try db.fetchOne(OpenCompanyKit.Issue.self, key: issue.id, in: "w") }
        #expect(saved?.title == "Renamed")
        let assigned = try await store.read { db in try db.fetch(OpenCompanyKit.Issue.self, in: "w", .json("assigneeId", issue.assigneeId ?? "")) }
        #expect(assigned.contains { $0.id == issue.id })
    }

    @Test @MainActor func observesChanges() async throws {
        let store = try Store()
        let live = Live(store, initial: 0) { db in try db.fetch(IssueLabel.self, in: "w").count }
        #expect(live.value == 0)
        let labels = try Fixture.decode([IssueLabel].self, "labels")
        try await store.write { db in try db.save(labels, in: "w") }
        for _ in 0..<50 where live.value == 0 {
            try await Task.sleep(for: .milliseconds(20))
        }
        #expect(live.value == labels.count)
    }

    @Test func matchesIssueQueries() throws {
        let issue = try #require(try Fixture.decode([OpenCompanyKit.Issue].self, "issues").first)
        #expect(IssueQuery(assigneeId: issue.assigneeId).matches(issue, category: .started))
        #expect(!IssueQuery(assigneeId: "someone").matches(issue, category: .started))
        #expect(!IssueQuery(categories: [.completed]).matches(issue, category: .started))
        #expect(!IssueQuery(text: "x").matches(issue, category: .started))
    }

    @Test func appliesIssueChangesLocally() throws {
        let issue = try #require(try Fixture.decode([OpenCompanyKit.Issue].self, "issues").first)
        let changed = IssueChange().title("New").assignee(nil).priority(.low).labels([]).applied(to: issue)
        #expect(changed.title == "New")
        #expect(changed.assigneeId == nil)
        #expect(changed.priorityLevel == .low)
        #expect(changed.labelIds.isEmpty)
    }

    @Test func togglesReactions() {
        let reactions = [Reaction(emoji: "👍", userIds: ["a"])]
        #expect(reactions.toggling("👍", by: "b", on: true).first?.userIds == ["a", "b"])
        #expect(reactions.toggling("👍", by: "a", on: false).isEmpty)
        #expect(reactions.toggling("🎉", by: "a", on: true).count == 2)
    }
}
