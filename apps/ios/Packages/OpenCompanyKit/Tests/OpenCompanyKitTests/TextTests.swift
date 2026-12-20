import Foundation
import Testing
@testable import OpenCompanyKit

struct TextTests {
    let sara = "01a2942e-c966-78e2-85f9-1b5e8b2e2089"
    let jun = "01a2942e-c966-78e2-85f9-1b5e8b2e2090"

    func name(_ id: String) -> String {
        id == sara ? "Sara Lee" : "Jun [Park]"
    }

    @Test func findsMentionedPeople() {
        #expect(Mentions.ids(in: "hi <@\(sara)> and <@\(sara.uppercased())> and <@\(jun)>") == [sara, jun])
        #expect(Mentions.ids(in: "no <@nope> here").isEmpty)
    }

    @Test func rendersMentions() {
        #expect(Mentions.plain("ping <@\(sara)>", name: name) == "ping @Sara Lee")
        #expect(Mentions.markdown("<@\(jun)>!", name: name) == "[@Jun \\[Park\\]](opencompany-mention://\(jun))!")
        #expect(Mentions.preview("## **Ship** it\n\n> soon <@\(sara)>", name: name) == "Ship it soon @Sara Lee")
    }

    @Test func encodesComposerText() {
        let text = "@Sara Lee and @Sara, look"
        let encoded = Mentions.encode(text, mentioning: [("Sara", jun), ("Sara Lee", sara)])
        #expect(encoded == "<@\(sara)> and <@\(jun)>, look")
    }

    @Test func detectsTheMentionBeingTyped() throws {
        let text = "hey @sa"
        let found = try #require(Mentions.query(in: text, before: text.endIndex))
        #expect(found.query == "sa")
        #expect(text[found.range] == "@sa")
        #expect(Mentions.query(in: "mail@sa", before: "mail@sa".endIndex) == nil)
        #expect(Mentions.query(in: "@sara lee is here", before: "@sara lee is here".endIndex) == nil)
    }

    @Test func parsesServerAddresses() throws {
        #expect(ServerAddress("acme.example.com")?.url.absoluteString == "https://acme.example.com")
        #expect(ServerAddress(" https://Acme.Example.com/ ")?.url.absoluteString == "https://acme.example.com")
        #expect(ServerAddress("localhost:3940")?.url.absoluteString == "http://localhost:3940")
        #expect(ServerAddress("192.168.0.4:3000")?.url.absoluteString == "http://192.168.0.4:3000")
        #expect(ServerAddress("http://acme.example.com") == nil)
        #expect(ServerAddress("not a server") == nil)
        #expect(ServerAddress("ftp://acme.example.com") == nil)
        let invite = try #require(ServerAddress("https://acme.example.com/invite/abc123?ref=mail"))
        #expect(invite.url.absoluteString == "https://acme.example.com")
        #expect(invite.invitation == "abc123")
        #expect(ServerAddress("https://example.com/team/opencompany")?.display == "example.com/team/opencompany")
    }

    @Test func makesTimeOrderedIdentifiers() throws {
        let early = UUIDv7.make(at: Date(timeIntervalSince1970: 1_800_000_000))
        let late = UUIDv7.make(at: Date(timeIntervalSince1970: 1_800_000_001))
        #expect(early < late)
        #expect(early.count == 36)
        let parts = early.split(separator: "-")
        #expect(parts.map(\.count) == [8, 4, 4, 4, 12])
        #expect(parts[2].first == "7")
        #expect("89ab".contains(try #require(parts[3].first)))
        #expect(early.hasPrefix("01a3185c-5000"))
    }

    @Test func makesPKCEPairs() throws {
        let pkce = PKCE()
        #expect(pkce.verifier.count == 43)
        #expect(pkce.challenge.count == 43)
        #expect(pkce.verifier.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" })
    }
}

struct EventStreamParserTests {
    @Test func readsServerSentEvents() {
        var parser = EventStreamParser()
        #expect(parser.feed(": ") == nil)
        #expect(parser.feed("") == nil)
        #expect(parser.feed("data: {\"a\":1}") == nil)
        #expect(parser.feed("") == .message("{\"a\":1}"))
        #expect(parser.feed("data:first") == nil)
        #expect(parser.feed("data: second") == nil)
        #expect(parser.feed("id: 4") == nil)
        #expect(parser.feed("") == .message("first\nsecond"))
        #expect(parser.feed("event: error") == nil)
        #expect(parser.feed("data: {\"code\":\"FORBIDDEN\"}") == nil)
        #expect(parser.feed("") == .failure("{\"code\":\"FORBIDDEN\"}"))
        #expect(parser.feed("event: done") == nil)
        #expect(parser.feed("") == .done)
    }
}

struct EndpointTests {
    let client = APIClient(server: URL(string: "https://acme.example.com/team")!, token: "ocs_token")

    @Test func buildsRequests() throws {
        let request = client.request(for: API.issues("w", IssueQuery(categories: [.started, .unstarted], text: "a+b & c")))
        let url = try #require(request.url?.absoluteString)
        #expect(url.hasPrefix("https://acme.example.com/team/api/workspaces/w/issues?"))
        #expect(url.contains("query=a%2Bb%20%26%20c"))
        #expect(url.contains("categories%5B%5D=started&categories%5B%5D=unstarted"))
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer ocs_token")
        #expect(request.httpBody == nil)
    }

    @Test func encodesBodies() throws {
        let read = client.request(for: API.markRead("c", through: nil))
        #expect(read.httpBody == Data("{}".utf8))
        let change = IssueChange().assignee(nil).priority(.high)
        let update = client.request(for: API.update("i", change))
        let body = try JSONSerialization.jsonObject(with: #require(update.httpBody)) as? [String: Any]
        #expect(body?["assigneeId"] is NSNull)
        #expect(body?["priority"] as? Int == 2)
        let create = client.request(for: API.createIssue(in: "t", IssueChange().title("New")))
        #expect(create.value(forHTTPHeaderField: "Idempotency-Key") != nil)
        let unreact = client.request(for: API.unreact("m", with: "👍"))
        #expect(unreact.url?.absoluteString == "https://acme.example.com/team/api/messages/m/reactions/%F0%9F%91%8D")
    }

    @Test func readsServerErrors() {
        let error = APIError(status: 400, body: Data(#"{"defined":false,"code":"BAD_REQUEST","message":"Message id is too far from the current time"}"#.utf8))
        #expect(error.code == "BAD_REQUEST")
        #expect(error.localizedDescription == "Message id is too far from the current time")
        #expect(APIError(status: 502, body: Data()).code == "HTTP_502")
    }
}
