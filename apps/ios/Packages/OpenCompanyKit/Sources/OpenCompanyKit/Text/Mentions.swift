import Foundation

public enum Mentions {
    public static let linkScheme = "opencompany-mention"

    public static func ids(in body: String) -> [String] {
        var seen = Set<String>()
        return body.matches(of: pattern).map { String($0.output.1).lowercased() }.filter { seen.insert($0).inserted }
    }

    public static func plain(_ body: String, name: (String) -> String) -> String {
        body.replacing(pattern) { "@" + name(String($0.output.1).lowercased()) }
    }

    public static func markdown(_ body: String, name: (String) -> String) -> String {
        body.replacing(pattern) { match in
            let id = String(match.output.1).lowercased()
            let label = name(id).replacing(#/[\[\]\\]/#) { "\\" + $0.output }
            return "[@\(label)](\(linkScheme)://\(id))"
        }
    }

    public static func preview(_ body: String, name: (String) -> String) -> String {
        plain(body, name: name)
            .replacing(#/\*\*|__|~~|`/#, with: "")
            .replacing(#/(?m)^[#>\-*\s]+/#, with: "")
            .replacing(#/\s+/#, with: " ")
            .trimmingCharacters(in: .whitespaces)
    }

    public static func encode(_ text: String, mentioning people: [(name: String, id: String)]) -> String {
        var result = text
        for person in people.sorted(by: { $0.name.count > $1.name.count }) {
            result = result.replacingOccurrences(of: "@\(person.name)", with: "<@\(person.id)>")
        }
        return result
    }

    public static func query(in text: String, before cursor: String.Index) -> (query: String, range: Range<String.Index>)? {
        let prefix = text[..<cursor]
        guard let at = prefix.lastIndex(of: "@") else { return nil }
        if at > text.startIndex, let before = text[..<at].last, !before.isWhitespace { return nil }
        let query = text[text.index(after: at)..<cursor]
        guard query.count <= 32, !query.contains(where: \.isNewline), query.filter({ $0 == " " }).count <= 1 else { return nil }
        return (String(query), at..<cursor)
    }

    private static var pattern: Regex<(Substring, Substring)> {
        #/<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>/#
    }
}
