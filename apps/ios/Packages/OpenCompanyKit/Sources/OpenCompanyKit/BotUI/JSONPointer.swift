import Foundation

extension JSONValue {
    public var bool: Bool? {
        if case .bool(let value) = self { return value }
        return nil
    }

    public var array: [JSONValue]? {
        if case .array(let value) = self { return value }
        return nil
    }

    public var object: [String: JSONValue]? {
        if case .object(let value) = self { return value }
        return nil
    }

    public subscript(key: String) -> JSONValue? {
        object?[key]
    }

    public var isTruthy: Bool {
        switch self {
        case .null: false
        case .bool(let value): value
        case .number(let value): value != 0 && !value.isNaN
        case .string(let value): !value.isEmpty
        case .array, .object: true
        }
    }

    public var scriptString: String {
        switch self {
        case .null: "null"
        case .bool(let value): value ? "true" : "false"
        case .number(let value): Self.scriptNumber(value)
        case .string(let value): value
        case .array(let items): items.map { $0 == .null ? "" : $0.scriptString }.joined(separator: ",")
        case .object: "[object Object]"
        }
    }

    private static func scriptNumber(_ value: Double) -> String {
        if value.isNaN { return "NaN" }
        if value.isInfinite { return value < 0 ? "-Infinity" : "Infinity" }
        if value == value.rounded(), abs(value) < 1e15 { return String(Int64(value)) }
        return String(value)
    }

    static func tokens(_ pointer: String) -> [String]? {
        guard !pointer.isEmpty else { return [] }
        guard pointer.hasPrefix("/") else { return nil }
        return pointer.dropFirst().split(separator: "/", omittingEmptySubsequences: false).map {
            $0.replacingOccurrences(of: "~1", with: "/").replacingOccurrences(of: "~0", with: "~")
        }
    }

    public func value(at pointer: String) -> JSONValue? {
        guard let tokens = Self.tokens(pointer) else { return nil }
        var current: JSONValue = self
        for token in tokens {
            switch current {
            case .object(let fields):
                guard let next = fields[token] else { return nil }
                current = next
            case .array(let items):
                guard let index = Int(token), items.indices.contains(index) else { return nil }
                current = items[index]
            default:
                return nil
            }
        }
        return current
    }

    public func setting(_ pointer: String, to value: JSONValue) -> JSONValue {
        guard let tokens = Self.tokens(pointer) else { return self }
        return Self.set(self, tokens[...], value)
    }

    private static func set(_ container: JSONValue?, _ tokens: ArraySlice<String>, _ value: JSONValue) -> JSONValue {
        guard let token = tokens.first else { return value }
        let rest = tokens.dropFirst()
        switch container {
        case .array(var items):
            if token == "-" {
                items.append(set(nil, rest, value))
            } else if let index = Int(token), index >= 0 {
                while items.count <= index { items.append(.null) }
                items[index] = set(items[index], rest, value)
            }
            return .array(items)
        case .object(var fields):
            fields[token] = set(fields[token], rest, value)
            return .object(fields)
        default:
            if token == "-" || Int(token) != nil {
                return set(.array([]), tokens, value)
            }
            return .object([token: set(nil, rest, value)])
        }
    }
}
