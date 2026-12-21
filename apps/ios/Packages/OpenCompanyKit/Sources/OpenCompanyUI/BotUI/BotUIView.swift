import OpenCompanyKit
import SwiftUI

struct BotUIView: View {
    var botId: String
    var source: BotUISource
    var onSubmitted: (() -> Void)?
    @State private var controller: BotUIController

    init(ui: BotUI, botId: String, source: BotUISource, onSubmitted: (() -> Void)? = nil) {
        self.botId = botId
        self.source = source
        self.onSubmitted = onSubmitted
        _controller = State(initialValue: BotUIController(ui: ui, botId: botId, source: source))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            BotElement(key: controller.model.root)
                .disabled(controller.busy != nil)
            if let note = controller.note {
                BotNoteRow(note: note)
                    .transition(.opacity)
            }
        }
        .animation(.snappy(duration: 0.2), value: controller.note)
        .environment(controller)
        .onAppear { controller.onSubmitted = onSubmitted }
        .sheet(item: $controller.form) { form in
            BotFormSheet(form: form)
        }
    }
}

struct BotNoteRow: View {
    var note: BotNote

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: note.tone == .failure ? "exclamationmark.circle.fill" : "arrowshape.turn.up.left.fill")
                .font(.caption)
            Text(note.text)
                .font(.footnote)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(note.tone == .failure ? Color.ocDestructive : Color.ocMutedForeground)
        .padding(.horizontal, 4)
        .accessibilityElement(children: .combine)
    }
}

struct BotFormSheet: View {
    var form: BotForm
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                BotUIView(ui: form.form.ui, botId: form.botId, source: .form(form.form.formId)) { dismiss() }
                    .padding(16)
            }
            .background(Color.ocBackground)
            .navigationTitle(form.form.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

struct BotElement: View {
    var key: String
    @Environment(BotUIController.self) private var controller

    var body: some View {
        if let element = controller.model.element(key), controller.model.isVisible(element) {
            content(element)
        }
    }

    @ViewBuilder
    private func content(_ element: UIElement) -> some View {
        let model = controller.model
        switch element.type {
        case "Card":
            VStack(alignment: .leading, spacing: 10) {
                let title = model.text("title", of: element)
                let description = model.text("description", of: element)
                if !title.isEmpty || !description.isEmpty {
                    VStack(alignment: .leading, spacing: 3) {
                        if !title.isEmpty { Text(title).font(.headline) }
                        if !description.isEmpty { BotMarkdown(text: description, secondary: true) }
                    }
                }
                children
            }
            .padding(12)
            .frame(maxWidth: 520, alignment: .leading)
            .background(Color.ocMuted.opacity(0.55), in: .rect(cornerRadius: 14, style: .continuous))
        case "Text":
            BotMarkdown(text: model.text("text", of: element))
        case "Context":
            BotMarkdown(text: model.text("text", of: element), secondary: true)
                .font(.footnote)
        case "Fields":
            BotFields(fields: model.prop("fields", of: element)?.array ?? [])
        case "Image":
            BotImage(element: element)
        case "Divider":
            Divider()
        case "Actions":
            FlowLayout(spacing: 8) { children }
        case "Form":
            VStack(alignment: .leading, spacing: 12) {
                let title = model.text("title", of: element)
                if !title.isEmpty { Text(title).font(.headline) }
                children
            }
            .accessibilityElement(children: .contain)
        case "Button":
            BotButton(key: key)
        case "TextInput":
            BotTextInput(key: key)
        case "Checkbox":
            BotCheckbox(key: key)
        case "Select":
            BotSelect(key: key)
        case "DateTimeInput":
            BotDateInput(key: key)
        default:
            EmptyView()
        }
    }

    private var children: some View {
        ForEach(controller.model.children(of: key), id: \.self) { child in
            AnyView(BotElement(key: child))
        }
    }
}

struct BotMarkdown: View {
    var text: String
    var secondary = false
    @Environment(Directory.self) private var directory

    var body: some View {
        MarkdownView(source: directory.markdown(text), compact: true, secondary: secondary)
    }
}

private struct BotFields: View {
    var fields: [JSONValue]

    var body: some View {
        Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 16, verticalSpacing: 6) {
            ForEach(Array(fields.enumerated()), id: \.offset) { _, field in
                GridRow {
                    Text(field["label"]?.scriptString ?? "")
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                    BotMarkdown(text: field["value"]?.scriptString ?? "")
                        .font(.subheadline)
                }
            }
        }
    }
}

private struct BotImage: View {
    var element: UIElement
    @Environment(BotUIController.self) private var controller

    var body: some View {
        let model = controller.model
        let url = URL(string: model.text("url", of: element)).flatMap { $0.scheme == "https" ? $0 : nil }
        let width = model.prop("width", of: element)?.number
        let height = model.prop("height", of: element)?.number
        let ratio = width.flatMap { width in height.map { width / max(1, $0) } } ?? 4 / 3
        AsyncImage(url: url, transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
            if let image = phase.image {
                image.resizable().scaledToFit()
            } else {
                Rectangle().fill(Color.ocMuted)
            }
        }
        .aspectRatio(ratio, contentMode: .fit)
        .frame(maxWidth: width.map { min($0, 480) } ?? 480, maxHeight: 320, alignment: .leading)
        .clipShape(.rect(cornerRadius: 10, style: .continuous))
        .accessibilityLabel(model.text("alt", of: element))
    }
}
