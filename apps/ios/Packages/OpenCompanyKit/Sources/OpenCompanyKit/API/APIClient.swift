import Foundation

public final class APIClient: Sendable {
    public let server: URL
    private let token: String?
    private let session: URLSession

    public init(server: URL, token: String? = nil, session: URLSession = .api) {
        self.server = server
        self.token = token
        self.session = session
    }

    @discardableResult
    public func send<Response>(_ endpoint: Endpoint<Response>) async throws -> Response {
        let (data, response) = try await session.data(for: request(for: endpoint))
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else { throw APIError(status: status, body: data) }
        return try JSONDecoder.api.decode(Response.self, from: data.isEmpty ? Data("null".utf8) : data)
    }

    public func stream<Item>(_ endpoint: Endpoint<Item>) -> AsyncThrowingStream<Item, any Error> {
        let request = streamRequest(for: endpoint)
        let session = session
        return AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    let (bytes, response) = try await session.bytes(for: request)
                    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                    guard status == 200 else {
                        var body = Data()
                        for try await byte in bytes.prefix(16_384) { body.append(byte) }
                        throw APIError(status: status, body: body)
                    }
                    var parser = EventStreamParser()
                    var line = Data()
                    for try await byte in bytes {
                        guard byte == 0x0A else {
                            line.append(byte)
                            continue
                        }
                        if line.last == 0x0D { line.removeLast() }
                        let event = parser.feed(String(decoding: line, as: UTF8.self))
                        line.removeAll(keepingCapacity: true)
                        switch event {
                        case .message(let data):
                            continuation.yield(try JSONDecoder.api.decode(Item.self, from: Data(data.utf8)))
                        case .failure(let data):
                            throw APIError(status: 500, body: Data(data.utf8))
                        case .done:
                            continuation.finish()
                            return
                        case nil:
                            continue
                        }
                    }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    private func streamRequest<Item>(for endpoint: Endpoint<Item>) -> URLRequest {
        var request = request(for: endpoint)
        request.timeoutInterval = 45
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        return request
    }

    public func url(_ path: String) -> URL {
        server.appending(path: path)
    }

    public func authorized(_ request: URLRequest) -> URLRequest {
        var request = request
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return request
    }

    func request<Response>(for endpoint: Endpoint<Response>) -> URLRequest {
        var components = URLComponents(url: url(endpoint.path), resolvingAgainstBaseURL: false)!
        if !endpoint.query.isEmpty {
            components.percentEncodedQuery = endpoint.query
                .map { "\(Self.encode($0))=\(Self.encode($1))" }
                .joined(separator: "&")
        }
        var request = URLRequest(url: components.url!)
        request.httpMethod = endpoint.method.rawValue
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request = authorized(request)
        if let body = endpoint.body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let key = endpoint.idempotencyKey { request.setValue(key, forHTTPHeaderField: "Idempotency-Key") }
        return request
    }

    private static let queryValue = CharacterSet.urlQueryAllowed.subtracting(CharacterSet(charactersIn: "+&=?#"))

    private static func encode(_ text: String) -> String {
        text.addingPercentEncoding(withAllowedCharacters: queryValue) ?? text
    }
}

extension URLSession {
    public static let api: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 30
        configuration.waitsForConnectivity = false
        configuration.httpAdditionalHeaders = ["User-Agent": UserAgent.value]
        return URLSession(configuration: configuration)
    }()
}

enum UserAgent {
    static let value: String = {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "0"
        let build = info?["CFBundleVersion"] as? String ?? "0"
        let system = ProcessInfo.processInfo.operatingSystemVersion
        return "opencompany-ios/\(version) (\(build); iOS \(system.majorVersion).\(system.minorVersion).\(system.patchVersion))"
    }()
}
