import Foundation

public struct Empty: Codable, Hashable, Sendable {
    public init() {}

    public init(from decoder: any Decoder) throws {}

    public func encode(to encoder: any Encoder) throws {}
}

public struct Endpoint<Response: Decodable & Sendable>: Sendable {
    public enum Method: String, Sendable {
        case get = "GET", post = "POST", patch = "PATCH", put = "PUT", delete = "DELETE"
    }

    public var method: Method
    public var path: String
    public var query: [(String, String)]
    public var body: Data?
    public var idempotencyKey: String?

    init(_ method: Method, _ path: String, query: [(String, String?)] = []) {
        self.method = method
        self.path = path
        self.query = query.compactMap { key, value in value.map { (key, $0) } }
    }

    init(_ method: Method, _ path: String, query: [(String, String?)] = [], body: some Encodable) {
        self.init(method, path, query: query)
        self.body = try? JSONEncoder.api.encode(body)
    }

    func idempotent(_ key: String = UUID().uuidString.lowercased()) -> Self {
        var copy = self
        copy.idempotencyKey = key
        return copy
    }
}
