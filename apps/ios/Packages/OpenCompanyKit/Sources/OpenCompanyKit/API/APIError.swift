import Foundation

public struct APIError: Error, Hashable, Sendable, LocalizedError {
    public var status: Int
    public var code: String
    public var message: String

    public var errorDescription: String? { message }

    public var isUnauthorized: Bool { status == 401 }

    public var isGone: Bool { status == 403 || status == 404 }

    init(status: Int, body: Data) {
        struct Payload: Decodable {
            var code: String
            var message: String
        }
        let payload = try? JSONDecoder.api.decode(Payload.self, from: body)
        self.status = status
        self.code = payload?.code ?? "HTTP_\(status)"
        self.message = payload?.message ?? HTTPURLResponse.localizedString(forStatusCode: status).capitalized
    }
}

extension Error {
    public var isOffline: Bool {
        guard let error = self as? URLError else { return false }
        return [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotConnectToHost, .cannotFindHost, .dataNotAllowed]
            .contains(error.code)
    }

    public var isCancellation: Bool {
        self is CancellationError || (self as? URLError)?.code == .cancelled
    }
}
