import Foundation

public struct BotUI: Codable, Hashable, Sendable {
    public static let catalogVersion = "opencompany/1"

    public static let components: Set<String> = [
        "Card", "Text", "Fields", "Image", "Context", "Divider", "Actions",
        "Button", "TextInput", "Checkbox", "Select", "DateTimeInput", "Form",
    ]

    public var catalog: String
    public var spec: UISpec

    public init(catalog: String = BotUI.catalogVersion, spec: UISpec) {
        self.catalog = catalog
        self.spec = spec
    }

    private enum Keys: String, CodingKey {
        case catalog, spec
    }

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: Keys.self)
        catalog = (try? container?.decode(String.self, forKey: .catalog)) ?? ""
        spec = (try? container?.decode(UISpec.self, forKey: .spec)) ?? UISpec(root: "", elements: [:])
    }

    public var isRenderable: Bool {
        catalog == Self.catalogVersion
            && spec.elements[spec.root] != nil
            && spec.elements.values.allSatisfy { Self.components.contains($0.type) }
    }
}

public struct UISpec: Codable, Hashable, Sendable {
    public var root: String
    public var elements: [String: UIElement]
    public var state: [String: JSONValue]?

    public init(root: String, elements: [String: UIElement], state: [String: JSONValue]? = nil) {
        self.root = root
        self.elements = elements
        self.state = state
    }
}

public struct UIElement: Codable, Hashable, Sendable {
    public var type: String
    public var props: [String: JSONValue]
    public var children: [String]
    public var visible: JSONValue?
    public var on: [String: [UIBinding]]

    public init(
        type: String,
        props: [String: JSONValue] = [:],
        children: [String] = [],
        visible: JSONValue? = nil,
        on: [String: [UIBinding]] = [:]
    ) {
        self.type = type
        self.props = props
        self.children = children
        self.visible = visible
        self.on = on
    }

    private enum Keys: String, CodingKey {
        case type, props, children, visible, on
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: Keys.self)
        type = try container.decode(String.self, forKey: .type)
        props = try container.decodeIfPresent([String: JSONValue].self, forKey: .props) ?? [:]
        children = try container.decodeIfPresent([String].self, forKey: .children) ?? []
        visible = try container.decodeIfPresent(JSONValue.self, forKey: .visible)
        let bound = try container.decodeIfPresent([String: OneOrMany<UIBinding>].self, forKey: .on) ?? [:]
        on = bound.mapValues(\.values)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: Keys.self)
        try container.encode(type, forKey: .type)
        try container.encode(props, forKey: .props)
        if !children.isEmpty { try container.encode(children, forKey: .children) }
        try container.encodeIfPresent(visible, forKey: .visible)
        if !on.isEmpty { try container.encode(on, forKey: .on) }
    }

    public subscript(prop: String) -> JSONValue? {
        props[prop]
    }
}

public struct UIBinding: Codable, Hashable, Sendable {
    public var action: String
    public var params: [String: JSONValue]?
    public var confirm: UIConfirm?

    public init(action: String, params: [String: JSONValue]? = nil, confirm: UIConfirm? = nil) {
        self.action = action
        self.params = params
        self.confirm = confirm
    }

    public static let localActions: Set<String> = ["setState", "pushState", "removeState", "validateForm"]

    public static let linkAction = "openUrl"

    public var isLocal: Bool { Self.localActions.contains(action) }

    public var isLink: Bool { action == Self.linkAction }

    public var isTool: Bool { !isLocal && !isLink }
}

public struct UIConfirm: Codable, Hashable, Sendable {
    public enum Variant: String, OpenEnum {
        case `default`, danger, unknown
    }

    public var title: String
    public var message: String
    public var confirmLabel: String?
    public var cancelLabel: String?
    public var variant: Variant?
}

struct OneOrMany<Value: Decodable>: Decodable {
    var values: [Value]

    init(from decoder: any Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let many = try? container.decode([Value].self) {
            values = many
        } else {
            values = [try container.decode(Value.self)]
        }
    }
}
