import Foundation

public struct ServerAddress: Hashable, Sendable {
    public var url: URL
    public var invitation: String?

    public init?(_ input: String) {
        var text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !text.contains(" ") else { return nil }
        if !text.contains("://") {
            text = (Self.isLocal(text) ? "http://" : "https://") + text
        }
        guard var components = URLComponents(string: text),
              let scheme = components.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = components.host, !host.isEmpty
        else { return nil }
        if scheme == "http" && !Self.isLocal(host) { return nil }
        let segments = components.path.split(separator: "/").map(String.init)
        if let index = segments.firstIndex(of: "invite"), index + 1 < segments.count {
            invitation = segments[index + 1]
            components.path = "/" + segments[..<index].joined(separator: "/")
        } else {
            invitation = nil
        }
        if components.path.hasSuffix("/") { components.path.removeLast() }
        components.query = nil
        components.fragment = nil
        components.scheme = scheme
        components.host = host.lowercased()
        guard let url = components.url else { return nil }
        self.url = url
    }

    public var display: String {
        let host = url.host() ?? url.absoluteString
        let port = url.port.map { ":\($0)" } ?? ""
        return host + port + url.path()
    }

    private static func isLocal(_ text: String) -> Bool {
        let host = text.split(separator: "/").first.map { $0.split(separator: ":").first.map(String.init) ?? "" } ?? ""
        if host == "localhost" || host.hasSuffix(".local") { return true }
        let parts = host.split(separator: ".").compactMap { UInt8($0) }
        guard parts.count == 4 else { return false }
        return parts[0] == 10 || parts[0] == 127 || (parts[0] == 192 && parts[1] == 168) || (parts[0] == 172 && (16...31).contains(parts[1]))
    }
}
