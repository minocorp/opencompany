import Foundation
import Synchronization
import Testing
@testable import OpenCompanyKit

enum Fixture {
    static func data(_ name: String) throws -> Data {
        let url = try #require(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
        return try Data(contentsOf: url)
    }

    static func decode<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
        try JSONDecoder.api.decode(T.self, from: data(name))
    }
}

final class MemorySecrets: SecretStore {
    private let values = Mutex<[String: Data]>([:])

    func data(for key: String) -> Data? {
        values.withLock { $0[key] }
    }

    func set(_ data: Data, for key: String) throws {
        values.withLock { $0[key] = data }
    }

    func remove(_ key: String) {
        _ = values.withLock { $0.removeValue(forKey: key) }
    }
}
