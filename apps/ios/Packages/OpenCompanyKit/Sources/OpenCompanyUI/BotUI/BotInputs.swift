import OpenCompanyKit
import SwiftUI

struct BotButton: View {
    var key: String
    @Environment(BotUIController.self) private var controller
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(\.openURL) private var openURL
    @State private var confirming = false

    var body: some View {
        if let element = controller.model.element(key) {
            let model = controller.model
            let style = model.prop("style", of: element)?.string
            let confirm = controller.confirmation(for: key)
            let busy = controller.busy == key
            let button = Button(role: style == "danger" ? .destructive : nil) {
                if confirm == nil { run() } else { confirming = true }
            } label: {
                Text(model.text("label", of: element))
                    .opacity(busy ? 0 : 1)
                    .overlay { if busy { ProgressView().controlSize(.small) } }
            }
            .controlSize(.regular)
            .disabled(model.flag("disabled", of: element) || !allowed(element))
            .confirmationDialog(confirm?.title ?? "", isPresented: $confirming, titleVisibility: .visible) {
                Button(confirm?.confirmLabel ?? model.text("label", of: element), role: style == "danger" || confirm?.variant == .danger ? .destructive : nil) {
                    run()
                }
                Button(confirm?.cancelLabel ?? String(localized: "Cancel"), role: .cancel) {}
            } message: {
                if let message = confirm?.message, !message.isEmpty { Text(message) }
            }
            .accessibilityValue(busy ? Text("Working") : Text(""))
            Group {
                switch style {
                case "primary": button.buttonStyle(.borderedProminent).tint(Color.ocPrimary).foregroundStyle(Color.ocPrimaryForeground)
                case "danger": button.buttonStyle(.bordered).tint(Color.ocDestructive)
                default: button.buttonStyle(.bordered)
                }
            }
        }
    }

    private func run() {
        let open = openURL
        Task { await controller.press(key, session: session) { open($0) } }
    }

    private func allowed(_ element: UIElement) -> Bool {
        guard let allowed = element["allowed"] else { return true }
        if let ids = allowed["userIds"]?.strings, !ids.contains(session.meId) { return false }
        if let roles = allowed["roles"]?.strings {
            let role = directory.member(session.meId)?.role ?? .member
            let mine = role == .owner || role == .admin ? "admin" : "member"
            if !roles.contains(mine) { return false }
        }
        return true
    }
}

struct BotField<Content: View>: View {
    var key: String
    var element: UIElement
    var showsLabel = true
    @ViewBuilder var content: Content
    @Environment(BotUIController.self) private var controller

    var body: some View {
        let model = controller.model
        VStack(alignment: .leading, spacing: 6) {
            if showsLabel {
                HStack(spacing: 2) {
                    Text(model.text("label", of: element))
                    if model.flag("required", of: element) { Text(verbatim: "*").foregroundStyle(Color.ocMutedForeground) }
                }
                .font(.subheadline.weight(.medium))
            }
            content
            let description = model.text("description", of: element)
            if !description.isEmpty {
                Text(description).font(.footnote).foregroundStyle(Color.ocMutedForeground)
            }
            if let error = model.errors[key] {
                Text(error).font(.footnote).foregroundStyle(Color.ocDestructive)
            }
        }
        .frame(maxWidth: 520, alignment: .leading)
    }
}

struct BotTextInput: View {
    var key: String
    @Environment(BotUIController.self) private var controller

    var body: some View {
        if let element = controller.model.element(key) {
            let model = controller.model
            let value = controller.binding("value", of: key)
            let limit = model.prop("maxLength", of: element)?.number.map(Int.init)
            let text = Binding<String> {
                value.wrappedValue?.string ?? ""
            } set: { new in
                value.wrappedValue = .string(limit.map { String(new.prefix($0)) } ?? new)
            }
            let multiline = model.flag("multiline", of: element)
            BotField(key: key, element: element) {
                TextField(model.text("placeholder", of: element), text: text, axis: multiline ? .vertical : .horizontal)
                    .lineLimit(multiline ? 3...8 : 1...1)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(Color.ocBackground, in: .rect(cornerRadius: 10, style: .continuous))
                    .overlay {
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .strokeBorder(model.errors[key] == nil ? Color.ocBorder : Color.ocDestructive, lineWidth: 1)
                    }
                    .accessibilityLabel(model.text("label", of: element))
            }
        }
    }
}

struct BotCheckbox: View {
    var key: String
    @Environment(BotUIController.self) private var controller

    var body: some View {
        if let element = controller.model.element(key) {
            let value = controller.binding("checked", of: key)
            BotField(key: key, element: element, showsLabel: false) {
                Toggle(isOn: Binding { value.wrappedValue?.bool == true } set: { value.wrappedValue = .bool($0) }) {
                    HStack(spacing: 2) {
                        Text(controller.model.text("label", of: element))
                        if controller.model.flag("required", of: element) { Text(verbatim: "*").foregroundStyle(Color.ocMutedForeground) }
                    }
                    .font(.subheadline.weight(.medium))
                }
                .toggleStyle(CheckToggleStyle())
            }
        }
    }
}

struct BotSelect: View {
    var key: String
    @Environment(BotUIController.self) private var controller
    @Environment(Directory.self) private var directory
    @State private var choosing = false

    var body: some View {
        if let element = controller.model.element(key) {
            let model = controller.model
            let value = controller.binding("value", of: key)
            let source = model.prop("source", of: element)?.string ?? "options"
            let multiple = model.flag("multiple", of: element)
            let selected = selection(value.wrappedValue)
            let placeholder = model.text("placeholder", of: element).isEmpty ? String(localized: "Choose…") : model.text("placeholder", of: element)
            BotField(key: key, element: element) {
                Group {
                    if source == "options", !multiple {
                        Menu {
                            Picker(model.text("label", of: element), selection: Binding { selected.first ?? "" } set: { value.wrappedValue = .string($0) }) {
                                ForEach(options(element), id: \.value) { option in
                                    Text(option.label).tag(option.value)
                                }
                            }
                        } label: {
                            field(summary(selected, element: element, source: source) ?? placeholder, placeholder: selected.isEmpty)
                        }
                    } else {
                        Button {
                            choosing = true
                        } label: {
                            field(summary(selected, element: element, source: source) ?? placeholder, placeholder: selected.isEmpty)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .accessibilityLabel(model.text("label", of: element))
            }
            .sheet(isPresented: $choosing) {
                ChoiceSheet(
                    title: model.text("label", of: element),
                    source: ChoiceSource(source),
                    options: options(element),
                    multiple: multiple,
                    selected: selected
                ) { chosen in
                    value.wrappedValue = multiple ? .array(chosen.map(JSONValue.string)) : chosen.first.map(JSONValue.string) ?? .null
                }
            }
        }
    }

    private func field(_ text: String, placeholder: Bool) -> some View {
        HStack {
            Text(text)
                .lineLimit(1)
                .foregroundStyle(placeholder ? Color.ocMutedForeground : Color.ocForeground)
            Spacer(minLength: 8)
            Image(systemName: "chevron.up.chevron.down")
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color.ocMutedForeground)
        }
        .padding(.horizontal, 12)
        .frame(minHeight: 42)
        .frame(maxWidth: 320)
        .background(Color.ocBackground, in: .rect(cornerRadius: 10, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .strokeBorder(controller.model.errors[key] == nil ? Color.ocBorder : Color.ocDestructive, lineWidth: 1)
        }
        .contentShape(.rect)
    }

    private func selection(_ value: JSONValue?) -> [String] {
        switch value {
        case .string(let text): text.isEmpty ? [] : [text]
        case .array(let items): items.compactMap(\.string)
        default: []
        }
    }

    private func options(_ element: UIElement) -> [ChoiceOption] {
        (controller.model.prop("options", of: element)?.array ?? []).compactMap { option in
            guard let value = option["value"]?.string else { return nil }
            return ChoiceOption(value: value, label: option["label"]?.scriptString ?? value)
        }
    }

    private func summary(_ selected: [String], element: UIElement, source: String) -> String? {
        guard !selected.isEmpty else { return nil }
        let labels = selected.map { id in
            switch source {
            case "members": directory.name(id)
            case "channels": directory.channel(id).map { "#\($0.name ?? "")" } ?? id
            case "teams": directory.team(id)?.name ?? id
            case "issues": directory.issueSummary(id)?.identifier ?? id
            default: options(element).first { $0.value == id }?.label ?? id
            }
        }
        return labels.formatted(.list(type: .and, width: .narrow))
    }
}

struct BotDateInput: View {
    var key: String
    @Environment(BotUIController.self) private var controller

    var body: some View {
        if let element = controller.model.element(key) {
            let model = controller.model
            let value = controller.binding("value", of: key)
            let withTime = model.prop("kind", of: element)?.string == "datetime"
            let date = value.wrappedValue?.string.flatMap { parse($0, withTime: withTime) }
            BotField(key: key, element: element, showsLabel: false) {
                HStack {
                    HStack(spacing: 2) {
                        Text(model.text("label", of: element))
                        if model.flag("required", of: element) { Text(verbatim: "*").foregroundStyle(Color.ocMutedForeground) }
                    }
                    .font(.subheadline.weight(.medium))
                    Spacer()
                    if let date {
                        DatePicker(
                            model.text("label", of: element),
                            selection: Binding { date } set: { value.wrappedValue = .string(format($0, withTime: withTime)) },
                            displayedComponents: withTime ? [.date, .hourAndMinute] : [.date]
                        )
                        .labelsHidden()
                        Button("Clear", systemImage: "xmark.circle.fill") { value.wrappedValue = .null }
                            .labelStyle(.iconOnly)
                            .foregroundStyle(Color.ocMutedForeground)
                    } else {
                        Button("Add") { value.wrappedValue = .string(format(.now, withTime: withTime)) }
                            .buttonStyle(.bordered)
                    }
                }
            }
        }
    }

    private func parse(_ text: String, withTime: Bool) -> Date? {
        if withTime { return ServerDate.parse(text) }
        let parts = text.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }

    private func format(_ date: Date, withTime: Bool) -> String {
        if withTime { return ServerDate.format(date) }
        let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}
