import Foundation

public enum APNsEnvironment: String, Codable, Sendable {
    case production, development

    public static var current: APNsEnvironment {
        #if DEBUG
            .development
        #else
            .production
        #endif
    }
}

public struct PushMessage: Codable, Hashable, Sendable {
    public var title: String
    public var body: String
    public var url: String?
    public var tag: String?
}

public struct PushRelay: Sendable {
    public static let standard = PushRelay(url: URL(string: "https://opencompany-push.minocorp.io")!)

    public var url: URL

    public init(url: URL) {
        self.url = url
    }

    func endpoint(deviceToken: Data, environment: APNsEnvironment, serverKey: String) async throws -> URL {
        struct Body: Encodable {
            var deviceToken: String
            var environment: APNsEnvironment
            var serverKey: String
        }
        struct Subscription: Decodable, Sendable {
            var endpoint: URL
        }
        let body = Body(
            deviceToken: deviceToken.map { String(format: "%02x", $0) }.joined(),
            environment: environment,
            serverKey: serverKey
        )
        let endpoint = Endpoint<Subscription>(.post, "/v1/subscriptions", body: body)
        return try await APIClient(server: url).send(endpoint).endpoint
    }
}

public struct PushRegistration: Sendable {
    public var relay: PushRelay
    public var keys: PushKeyStore

    public init(relay: PushRelay = .standard, keys: PushKeyStore = .shared) {
        self.relay = relay
        self.keys = keys
    }

    public func register(_ account: Account, client: APIClient, deviceToken: Data) async throws {
        let keys = try keys.keysCreatingIfNeeded(for: account.id)
        let serverKey = try await client.send(API.pushKey).publicKey
        let endpoint = try await relay.endpoint(deviceToken: deviceToken, environment: .current, serverKey: serverKey)
        if let previous = savedEndpoint(for: account), previous != endpoint {
            _ = try? await client.send(API.unsubscribe(endpoint: previous))
        }
        try await client.send(API.subscribe(endpoint: endpoint, keys: keys.subscriptionKeys))
        AppGroup.defaults.set(endpoint, forKey: "push.endpoint.\(account.id)")
    }

    public func unregister(_ account: Account, client: APIClient) async {
        guard let endpoint = savedEndpoint(for: account) else { return }
        _ = try? await client.send(API.unsubscribe(endpoint: endpoint))
        AppGroup.defaults.removeObject(forKey: "push.endpoint.\(account.id)")
    }

    private func savedEndpoint(for account: Account) -> URL? {
        AppGroup.defaults.url(forKey: "push.endpoint.\(account.id)")
    }
}

public struct ReceivedPush: Sendable {
    public var account: Account
    public var message: PushMessage

    public var link: URL? {
        message.url.flatMap { URL(string: $0, relativeTo: account.server)?.absoluteURL }
    }

    public static func open(_ ciphertext: String, accounts: [Account], keys: PushKeyStore = .shared) -> ReceivedPush? {
        guard let body = Data(base64URLEncoded: ciphertext) else { return nil }
        for account in accounts {
            guard let plaintext = try? keys.keys(for: account.id)?.decrypt(body),
                  let message = try? JSONDecoder.api.decode(PushMessage.self, from: plaintext)
            else { continue }
            return ReceivedPush(account: account, message: message)
        }
        return nil
    }
}
