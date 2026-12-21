import Foundation
import GRDB

public final class Store: Sendable {
    public let writer: any DatabaseWriter

    public init(at url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        writer = try DatabasePool(path: url.path(percentEncoded: false), configuration: Self.configuration)
        try Self.migrator.migrate(writer)
    }

    public init() throws {
        writer = try DatabaseQueue(configuration: Self.configuration)
        try Self.migrator.migrate(writer)
    }

    @discardableResult
    public func write<T: Sendable>(_ updates: @Sendable @escaping (Database) throws -> T) async throws -> T {
        try await writer.write(updates)
    }

    public func read<T: Sendable>(_ value: @Sendable @escaping (Database) throws -> T) async throws -> T {
        try await writer.read(value)
    }

    public func readNow<T>(_ value: (Database) throws -> T) throws -> T {
        try writer.unsafeReentrantRead(value)
    }

    private static var configuration: Configuration {
        var configuration = Configuration()
        configuration.label = "opencompany"
        return configuration
    }

    private static var migrator: DatabaseMigrator {
        var migrator = DatabaseMigrator()
        migrator.eraseDatabaseOnSchemaChange = true
        migrator.registerMigration("entities") { db in
            try db.execute(
                sql: """
                    CREATE TABLE entity (
                        kind TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        key TEXT NOT NULL,
                        parent TEXT,
                        thread TEXT,
                        sort TEXT NOT NULL,
                        json TEXT NOT NULL
                    );
                    CREATE UNIQUE INDEX entity_key ON entity (kind, scope, key);
                    CREATE INDEX entity_sort ON entity (kind, scope, sort);
                    CREATE INDEX entity_parent ON entity (kind, scope, parent, sort);
                    CREATE INDEX entity_thread ON entity (kind, scope, thread, sort);
                    """
            )
        }
        migrator.registerMigration("refresh cache for v0.2") { db in
            try db.execute(sql: "DELETE FROM entity WHERE kind != 'draft'")
        }
        return migrator
    }
}

public enum Filter: Sendable {
    case all
    case parent(String)
    case thread(String)
    case keys([String])
    case json(String, String)
    case before(String)

    fileprivate var clause: (String, StatementArguments) {
        switch self {
        case .all: ("", [])
        case .parent(let parent): ("AND parent = ?", [parent])
        case .thread(let root): ("AND (key = ? OR thread = ?)", [root, root])
        case .keys(let keys): ("AND key IN (\(databaseQuestionMarks(count: keys.count)))", StatementArguments(keys))
        case .json(let path, let value): ("AND json_extract(json, ?) = ?", ["$.\(path)", value])
        case .before(let sort): ("AND sort < ?", [sort])
        }
    }
}

extension Database {
    public func fetch<R: Record>(_ type: R.Type, in scope: String, _ filters: Filter..., descending: Bool = false, limit: Int? = nil) throws -> [R] {
        var sql = "SELECT json FROM entity WHERE kind = ? AND scope = ?"
        var arguments: StatementArguments = [R.kind, scope]
        for filter in filters {
            let (clause, values) = filter.clause
            sql += " " + clause
            arguments += values
        }
        sql += descending ? " ORDER BY sort DESC, key DESC" : " ORDER BY sort, key"
        if let limit { sql += " LIMIT \(limit)" }
        return try String.fetchAll(self, sql: sql, arguments: arguments).map(decode)
    }

    public func fetchOne<R: Record>(_ type: R.Type, key: String, in scope: String) throws -> R? {
        try String.fetchOne(
            self,
            sql: "SELECT json FROM entity WHERE kind = ? AND scope = ? AND key = ?",
            arguments: [R.kind, scope, key]
        ).map(decode)
    }

    public func save<R: Record>(_ record: R, in scope: String) throws {
        let json = String(decoding: try JSONEncoder.api.encode(record), as: UTF8.self)
        try execute(
            sql: """
                INSERT INTO entity (kind, scope, key, parent, thread, sort, json) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (kind, scope, key) DO UPDATE SET
                    parent = excluded.parent, thread = excluded.thread, sort = excluded.sort, json = excluded.json
                WHERE json IS NOT excluded.json
                """,
            arguments: [R.kind, scope, record.key, record.parent, record.thread, record.sort, json]
        )
    }

    public func save<R: Record>(_ records: some Sequence<R>, in scope: String) throws {
        for record in records { try save(record, in: scope) }
    }

    public func remove<R: Record>(_ type: R.Type, keys: [String], in scope: String) throws {
        guard !keys.isEmpty else { return }
        try execute(
            sql: "DELETE FROM entity WHERE kind = ? AND scope = ? AND key IN (\(databaseQuestionMarks(count: keys.count)))",
            arguments: [R.kind, scope] + StatementArguments(keys)
        )
    }

    public func remove<R: Record>(_ type: R.Type, in scope: String, _ filters: Filter...) throws {
        var sql = "DELETE FROM entity WHERE kind = ? AND scope = ?"
        var arguments: StatementArguments = [R.kind, scope]
        for filter in filters {
            let (clause, values) = filter.clause
            sql += " " + clause
            arguments += values
        }
        try execute(sql: sql, arguments: arguments)
    }

    public func replace<R: Record>(_ records: [R], in scope: String, where matches: (R) -> Bool = { _ in true }) throws {
        let kept = Set(records.map(\.key))
        let stale = try fetch(R.self, in: scope).filter { matches($0) && !kept.contains($0.key) }.map(\.key)
        try remove(R.self, keys: stale, in: scope)
        try save(records, in: scope)
    }

    public func update<R: Record>(_ type: R.Type, key: String, in scope: String, _ change: (inout R) -> Void) throws {
        guard var record = try fetchOne(R.self, key: key, in: scope) else { return }
        change(&record)
        try save(record, in: scope)
    }

    private func decode<R: Record>(_ json: String) throws -> R {
        try JSONDecoder.api.decode(R.self, from: Data(json.utf8))
    }
}
