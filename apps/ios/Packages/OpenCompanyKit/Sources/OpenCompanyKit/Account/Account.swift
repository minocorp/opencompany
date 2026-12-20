import CryptoKit
import Foundation

public struct Account: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var server: URL
    public var userId: String
    public var name: String
    public var email: String?
    public var workspaceId: String?

    public init(server: URL, user: AppSession.User) {
        let digest = SHA256.hash(data: Data("\(server.absoluteString)|\(user.id)".utf8))
        id = digest.prefix(10).map { String(format: "%02x", $0) }.joined()
        self.server = server
        userId = user.id
        name = user.name
        email = user.email
    }

    public var serverName: String {
        ServerAddress(server.absoluteString)?.display ?? server.absoluteString
    }

    public var databaseURL: URL {
        URL.applicationSupportDirectory.appending(path: "Accounts/\(id).sqlite")
    }
}

public struct AccountStore: Sendable {
    public static let shared = AccountStore(keychain: Keychain.shared)

    private static let key = "accounts"
    private let keychain: any SecretStore

    public init(keychain: any SecretStore) {
        self.keychain = keychain
    }

    public func accounts() -> [Account] {
        guard let data = AppGroup.defaults.data(forKey: Self.key) else { return [] }
        return (try? JSONDecoder.api.decode([Account].self, from: data)) ?? []
    }

    public func save(_ accounts: [Account]) {
        AppGroup.defaults.set(try? JSONEncoder.api.encode(accounts), forKey: Self.key)
    }

    public func token(for account: Account) -> String? {
        keychain.data(for: "session.\(account.id)").map { String(decoding: $0, as: UTF8.self) }
    }

    public func setToken(_ token: String, for account: Account) throws {
        try keychain.set(Data(token.utf8), for: "session.\(account.id)")
    }

    public func forget(_ account: Account) {
        keychain.remove("session.\(account.id)")
        keychain.remove("push.\(account.id)")
        try? FileManager.default.removeItem(at: account.databaseURL.deletingPathExtension().appendingPathExtension("sqlite-wal"))
        try? FileManager.default.removeItem(at: account.databaseURL.deletingPathExtension().appendingPathExtension("sqlite-shm"))
        try? FileManager.default.removeItem(at: account.databaseURL)
    }
}
