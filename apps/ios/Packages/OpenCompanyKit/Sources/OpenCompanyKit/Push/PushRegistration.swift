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


public struct PushRelay: Sendable {
    public static let standard = PushRelay(url: URL(string: "https://opencompany-push.minocorp.io")!)

    public var url: URL

    public init(url: URL) {
        self.url = url
    }

    public enum PushType: String, Encodable, Sendable {
        case alert, voip
    }

    func endpoint(deviceToken: Data, environment: APNsEnvironment, serverKey: String, type: PushType = .alert) async throws -> URL {
        struct Body: Encodable {
            var deviceToken: String
            var environment: APNsEnvironment
            var serverKey: String
            var pushType: PushType
        }
        struct Subscription: Decodable, Sendable {
            var endpoint: URL
        }
        let body = Body(
            deviceToken: deviceToken.map { String(format: "%02x", $0) }.joined(),
            environment: environment,
            serverKey: serverKey,
            pushType: type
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

    public func register(_ account: Account, client: APIClient, deviceToken: Data, purpose: PushPurpose = .alerts) async throws {
        let keys = try keys.keysCreatingIfNeeded(for: account.id)
        let serverKey = try await client.send(API.pushKey).publicKey
        let endpoint = try await relay.endpoint(
            deviceToken: deviceToken,
            environment: .current,
            serverKey: serverKey,
            type: purpose == .calls ? .voip : .alert
        )
        if let previous = savedEndpoint(for: account, purpose: purpose), previous != endpoint {
            _ = try? await client.send(API.unsubscribe(endpoint: previous))
        }
        try await client.send(API.subscribe(endpoint: endpoint, keys: keys.subscriptionKeys, purpose: purpose))
        AppGroup.defaults.set(endpoint, forKey: Self.key(account, purpose))
    }

    public func unregister(_ account: Account, client: APIClient) async {
        for purpose in [PushPurpose.alerts, .calls] {
            guard let endpoint = savedEndpoint(for: account, purpose: purpose) else { continue }
            _ = try? await client.send(API.unsubscribe(endpoint: endpoint))
            AppGroup.defaults.removeObject(forKey: Self.key(account, purpose))
        }
    }

    private func savedEndpoint(for account: Account, purpose: PushPurpose) -> URL? {
        AppGroup.defaults.url(forKey: Self.key(account, purpose))
    }

    private static func key(_ account: Account, _ purpose: PushPurpose) -> String {
        purpose == .alerts ? "push.endpoint.\(account.id)" : "push.calls.\(account.id)"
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
