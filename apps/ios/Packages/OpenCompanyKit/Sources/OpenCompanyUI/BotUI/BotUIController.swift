import OpenCompanyKit
import SwiftUI

enum BotUISource: Hashable {
    case message(String)
    case form(String)

    func context(element: String) -> ToolContext {
        switch self {
        case .message(let id): ToolContext(messageId: id, elementId: element)
        case .form(let id): ToolContext(elementId: element, formId: id)
        }
    }
}

struct BotNote: Hashable {
    enum Tone: Hashable {
        case reply, failure
    }

    var text: String
    var tone: Tone

    static func failure(_ text: String) -> BotNote { BotNote(text: text, tone: .failure) }

    static func of(_ outcome: ToolOutcome) -> BotNote? {
        switch outcome.status {
        case .offline: return .failure(String(localized: "The bot is offline"))
        case .expired: return .failure(String(localized: "The bot didn’t respond"))
        default: break
        }
        if let reply = outcome.reply { return BotNote(text: reply, tone: outcome.isError ? .failure : .reply) }
        if outcome.isError { return .failure(String(localized: "The bot couldn’t do that")) }
        return nil
    }
}

struct BotForm: Identifiable, Hashable {
    var botId: String
    var form: ToolOutcome.Form

    var id: String { form.formId }
}

@MainActor
@Observable
final class BotUIController {
    var model: UIModel
    var busy: String?
    var note: BotNote?
    var form: BotForm?
    let botId: String
    let source: BotUISource
    @ObservationIgnored var onSubmitted: (() -> Void)?

    init(ui: BotUI, botId: String, source: BotUISource) {
        model = UIModel(ui.spec)
        self.botId = botId
        self.source = source
    }

    func binding(_ prop: String, of key: String) -> Binding<JSONValue?> {
        Binding {
            guard let element = self.model.element(key), let path = self.model.boundPath(prop, of: element) else { return nil }
            return self.model.value(at: path)
        } set: { value in
            guard let element = self.model.element(key), let path = self.model.boundPath(prop, of: element) else { return }
            self.model.set(path, to: value ?? .null)
        }
    }

    func confirmation(for key: String) -> UIConfirm? {
        guard let bindings = model.element(key)?.on["press"] else { return nil }
        return bindings.lazy.compactMap { self.model.confirmation(of: $0) }.first
    }

    func press(_ key: String, session: WorkspaceSession, open: (URL) -> Void) async {
        guard busy == nil, let element = model.element(key) else { return }
        var submitted = false
        for binding in element.on["press"] ?? [] {
            if binding.isLocal {
                guard model.perform(binding, from: key) else { return }
                continue
            }
            if binding.isLink {
                if let text = model.parameters(of: binding)["url"]?.string, let url = URL(string: text), url.scheme == "https" {
                    open(url)
                }
                continue
            }
            busy = key
            defer { busy = nil }
            do {
                let outcome = try await session.invoke(
                    binding.action,
                    of: botId,
                    surface: .ui,
                    arguments: model.parameters(of: binding),
                    context: source.context(element: key)
                )
                model.errors = outcome.errors ?? [:]
                note = BotNote.of(outcome)
                guard outcome.status != .offline, outcome.status != .expired, outcome.errors == nil, !outcome.isError else { return }
                if let form = outcome.form {
                    self.form = BotForm(botId: botId, form: form)
                    return
                }
                submitted = true
            } catch {
                note = .failure(error.localizedDescription)
                return
            }
        }
        if submitted { onSubmitted?() }
    }
}
