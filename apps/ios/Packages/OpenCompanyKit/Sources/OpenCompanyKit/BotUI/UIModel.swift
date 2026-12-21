import Foundation

public struct UIModel: Hashable, Sendable {
    public let spec: UISpec
    public private(set) var state: JSONValue
    public var errors: [String: String] = [:]
    private let parents: [String: String]

    public init(_ spec: UISpec) {
        self.spec = spec
        state = .object(spec.state ?? [:])
        var parents: [String: String] = [:]
        for (key, element) in spec.elements {
            for child in element.children where parents[child] == nil {
                parents[child] = key
            }
        }
        self.parents = parents
    }

    public var root: String { spec.root }

    public func element(_ key: String) -> UIElement? {
        spec.elements[key]
    }

    public func children(of key: String) -> [String] {
        (spec.elements[key]?.children ?? []).filter { child in
            guard let element = spec.elements[child] else { return false }
            return isVisible(element)
        }
    }

    public func isVisible(_ element: UIElement) -> Bool {
        evaluate(element.visible)
    }

    public func value(at pointer: String) -> JSONValue? {
        state.value(at: pointer)
    }

    public mutating func set(_ pointer: String, to value: JSONValue) {
        state = state.setting(pointer, to: value)
    }

    public func resolve(_ value: JSONValue) -> JSONValue {
        switch value {
        case .object(let fields):
            if let path = fields["$state"]?.string ?? fields["$bindState"]?.string {
                return state.value(at: path) ?? .null
            }
            if let template = fields["$template"]?.string {
                return .string(interpolate(template))
            }
            return .object(fields.mapValues(resolve))
        case .array(let items):
            return .array(items.map(resolve))
        default:
            return value
        }
    }

    public func prop(_ name: String, of element: UIElement) -> JSONValue? {
        element.props[name].map(resolve)
    }

    public func text(_ name: String, of element: UIElement) -> String {
        guard let value = prop(name, of: element) else { return "" }
        if case .null = value { return "" }
        return value.scriptString
    }

    public func flag(_ name: String, of element: UIElement) -> Bool {
        prop(name, of: element)?.bool == true
    }

    public func boundPath(_ name: String, of element: UIElement) -> String? {
        if case .object(let fields) = element.props[name] { return fields["$bindState"]?.string }
        return nil
    }

    public func interpolate(_ template: String) -> String {
        var result = ""
        var rest = Substring(template)
        while let start = rest.range(of: "${") {
            result += rest[..<start.lowerBound]
            let after = rest[start.upperBound...]
            guard let end = after.firstIndex(of: "}") else {
                result += rest[start.lowerBound...]
                return result
            }
            let path = String(after[..<end])
            let pointer = path.hasPrefix("/") ? path : "/" + path
            if let value = state.value(at: pointer), value != .null {
                result += value.scriptString
            }
            rest = after[after.index(after: end)...]
        }
        return result + rest
    }

    public func evaluate(_ condition: JSONValue?) -> Bool {
        guard let condition else { return true }
        switch condition {
        case .bool(let value):
            return value
        case .array(let items):
            return items.allSatisfy { evaluate($0) }
        case .object(let fields):
            if case .array(let items) = fields["and"] ?? fields["$and"] {
                return items.allSatisfy { evaluate($0) }
            }
            if case .array(let items) = fields["or"] ?? fields["$or"] {
                return items.contains { evaluate($0) }
            }
            guard let path = fields["$state"]?.string else {
                if let inner = fields["not"] { return !evaluate(inner) }
                return false
            }
            let value = state.value(at: path)
            let result: Bool
            if let operand = fields["eq"] {
                result = value == resolve(operand)
            } else if let operand = fields["neq"] {
                result = value != resolve(operand)
            } else {
                result = value?.isTruthy ?? false
            }
            return fields["not"] == .bool(true) ? !result : result
        default:
            return false
        }
    }

    public func parameters(of binding: UIBinding) -> [String: JSONValue] {
        (binding.params ?? [:]).mapValues { value in
            if case .object(let fields) = value, let path = fields["$state"]?.string {
                return state.value(at: path) ?? .null
            }
            return value
        }
    }

    public func confirmation(of binding: UIBinding) -> UIConfirm? {
        guard var confirm = binding.confirm else { return nil }
        confirm.title = interpolate(confirm.title)
        confirm.message = interpolate(confirm.message)
        return confirm
    }

    @discardableResult
    public mutating func perform(_ binding: UIBinding, from elementKey: String) -> Bool {
        let params = parameters(of: binding)
        switch binding.action {
        case "setState":
            if let path = params["statePath"]?.string {
                set(path, to: params["value"] ?? .null)
            }
        case "pushState":
            if let path = params["statePath"]?.string {
                var items = state.value(at: path)?.array ?? []
                items.append(deepResolve(params["value"] ?? .null))
                set(path, to: .array(items))
                if let clear = params["clearStatePath"]?.string {
                    set(clear, to: .string(""))
                }
            }
        case "removeState":
            if let path = params["statePath"]?.string, let index = params["index"]?.number.map(Int.init) {
                let items = state.value(at: path)?.array ?? []
                set(path, to: .array(items.enumerated().filter { $0.offset != index }.map(\.element)))
            }
        case "validateForm":
            let valid = validate(from: elementKey)
            set(params["statePath"]?.string ?? "/formValidation", to: .object(["valid": .bool(valid)]))
            return valid
        default:
            break
        }
        return true
    }

    public mutating func validate(from elementKey: String) -> Bool {
        let scope = form(containing: elementKey) ?? root
        var missing: [String: String] = [:]
        for key in descendants(of: scope) {
            guard let element = spec.elements[key], flag("required", of: element), isEmpty(element) else { continue }
            missing[key] = String(localized: "Required")
        }
        for key in descendants(of: scope) where errors[key] == String(localized: "Required") {
            errors[key] = nil
        }
        errors.merge(missing) { _, new in new }
        return missing.isEmpty
    }

    public func ancestors(of key: String) -> [String] {
        var chain: [String] = []
        var current = parents[key]
        while let parent = current, !chain.contains(parent) {
            chain.append(parent)
            current = parents[parent]
        }
        return chain
    }

    private func form(containing key: String) -> String? {
        ancestors(of: key).first { spec.elements[$0]?.type == "Form" }
    }

    private func descendants(of key: String) -> [String] {
        var found: [String] = []
        var queue = children(of: key)
        while let next = queue.first {
            queue.removeFirst()
            guard !found.contains(next) else { continue }
            found.append(next)
            queue += children(of: next)
        }
        return found
    }

    private func isEmpty(_ element: UIElement) -> Bool {
        let name = element.type == "Checkbox" ? "checked" : "value"
        switch prop(name, of: element) {
        case nil, .null: return true
        case .string(let text): return text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        case .array(let items): return items.isEmpty
        case .bool(let value): return !value
        default: return false
        }
    }

    private func deepResolve(_ value: JSONValue) -> JSONValue {
        switch value {
        case .string("$id"):
            return .string(UUIDv7.make())
        case .object(let fields):
            if fields.count == 1, let path = fields["$state"]?.string { return state.value(at: path) ?? .null }
            if fields.count == 1, fields["$id"] != nil { return .string(UUIDv7.make()) }
            return .object(fields.mapValues(deepResolve))
        case .array(let items):
            return .array(items.map(deepResolve))
        default:
            return value
        }
    }
}
