import OpenCompanyKit
import SwiftUI
import UIKit
import WebKit

enum AppSource: Hashable {
    case message(String)
    case home(String)

    var key: String {
        switch self {
        case .message(let id): "message:\(id)"
        case .home(let botId): "home:\(botId)"
        }
    }

    var context: ToolContext {
        switch self {
        case .message(let id): ToolContext(messageId: id)
        case .home: ToolContext(home: true)
        }
    }
}

struct AppBridgeError: Error {
    var code: Int
    var message: String

    static func notFound(_ method: String) -> AppBridgeError {
        AppBridgeError(code: -32601, message: "\(method) is not supported here")
    }
}

@MainActor
@Observable
final class AppFrameBudget {
    static let shared = AppFrameBudget()
    static let capacity = 3

    private(set) var live: [String] = []
    @ObservationIgnored private let snapshots = NSCache<NSString, UIImage>()

    func claim(_ key: String) {
        live.removeAll { $0 == key }
        live.append(key)
        if live.count > Self.capacity { live.removeFirst(live.count - Self.capacity) }
    }

    func release(_ key: String) {
        live.removeAll { $0 == key }
    }

    func snapshot(_ key: String) -> UIImage? {
        snapshots.object(forKey: key as NSString)
    }

    func keep(_ image: UIImage, for key: String) {
        snapshots.setObject(image, forKey: key as NSString)
    }
}

struct AppFrameView: View {
    var botId: String
    var resourceUri: String
    var source: AppSource
    var toolInput: JSONValue?
    var toolResult: JSONValue?
    var fills = false
    @Environment(WorkspaceSession.self) private var session
    @Environment(\.openURL) private var openURL
    @State private var resource: AppResource?
    @State private var failure: String?
    @State private var height: CGFloat = 112
    @State private var link: URL?
    @State private var linkAnswer: CheckedContinuation<Bool, Never>?
    private var budget: AppFrameBudget { .shared }

    var body: some View {
        Group {
            if let failure {
                Text(failure).font(.footnote).foregroundStyle(Color.ocMutedForeground)
            } else if let resource, fills || budget.live.contains(source.key) {
                AppWebView(
                    key: source.key,
                    document: AppDocument.html(resource.text, policy: resource.csp),
                    toolInput: toolInput,
                    toolResult: toolResult,
                    scrolls: fills,
                    request: request,
                    resized: { height = min(max($0, 40), fills ? 4000 : 640) }
                )
                .frame(height: fills ? nil : height)
            } else if let image = budget.snapshot(source.key) {
                Image(uiImage: image).resizable().scaledToFit().frame(height: height)
            } else if fills {
                ProgressView()
            } else {
                RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.ocMuted).frame(height: height)
            }
        }
        .frame(maxWidth: fills ? .infinity : 560, maxHeight: fills ? .infinity : nil, alignment: .topLeading)
        .clipShape(.rect(cornerRadius: fills ? 0 : 12, style: .continuous))
        .onAppear { budget.claim(source.key) }
        .onDisappear { if !fills { budget.release(source.key) } }
        .task(id: resourceUri) {
            do {
                resource = try await session.resource(resourceUri, of: botId)
            } catch {
                failure = error.localizedDescription
            }
        }
        .alert("Open this link?", isPresented: Binding { link != nil } set: { if !$0 { answer(false) } }) {
            Button("Open") { answer(true) }
            Button("Cancel", role: .cancel) { answer(false) }
        } message: {
            Text(link?.absoluteString ?? "")
        }
    }

    private func answer(_ open: Bool) {
        if open, let link { openURL(link) }
        link = nil
        linkAnswer?.resume(returning: open)
        linkAnswer = nil
    }

    private func request(_ method: String, _ params: [String: JSONValue]) async throws -> JSONValue {
        switch method {
        case "ui/initialize":
            return [
                "protocolVersion": "2026-01-26",
                "hostInfo": ["name": "opencompany", "version": "1"],
                "hostCapabilities": ["openLinks": [:], "serverTools": [:]],
                "hostContext": AppDocument.hostContext(scheme: UITraitCollection.current.userInterfaceStyle),
            ]
        case "ping":
            return [:]
        case "tools/call":
            let name = params["name"]?.string ?? ""
            let outcome = try await session.invoke(
                name,
                of: botId,
                surface: .app,
                arguments: params["arguments"]?.object ?? [:],
                context: source.context
            )
            switch outcome.status {
            case .offline: throw AppBridgeError(code: -32000, message: "The bot is offline")
            case .expired: throw AppBridgeError(code: -32000, message: "The bot did not respond")
            case .deferred: return ["content": [["type": "text", "text": "The bot is working on it"]]]
            default: return outcome.result.map(JSONValue.object) ?? [:]
            }
        case "ui/open-link":
            guard let text = params["url"]?.string, let url = URL(string: text), ["http", "https"].contains(url.scheme ?? "") else {
                throw AppBridgeError(code: -32602, message: "Only web links open")
            }
            let opened = await withCheckedContinuation { continuation in
                linkAnswer?.resume(returning: false)
                linkAnswer = continuation
                link = url
            }
            guard opened else { throw AppBridgeError(code: -32000, message: "The person did not open the link") }
            return [:]
        default:
            throw AppBridgeError.notFound(method)
        }
    }
}

struct AppWebView: UIViewRepresentable {
    var key: String
    var document: String
    var toolInput: JSONValue?
    var toolResult: JSONValue?
    var scrolls: Bool
    var request: (String, [String: JSONValue]) async throws -> JSONValue
    var resized: (CGFloat) -> Void
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.allowsInlineMediaPlayback = true
        configuration.dataDetectorTypes = []
        let controller = configuration.userContentController
        controller.addUserScript(WKUserScript(source: AppDocument.shim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        controller.add(WeakHandler(context.coordinator), name: AppDocument.handlerName)
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = scrolls
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.allowsLinkPreview = false
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        #if DEBUG
            view.isInspectable = true
        #endif
        context.coordinator.view = view
        context.coordinator.parent = self
        view.loadHTMLString(document, baseURL: nil)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        let coordinator = context.coordinator
        coordinator.parent = self
        let appearance = "\(colorScheme)-\(dynamicTypeSize)"
        if coordinator.appearance != appearance {
            let changed = coordinator.appearance != nil
            coordinator.appearance = appearance
            if changed, coordinator.ready {
                coordinator.notify("ui/notifications/host-context-changed", AppDocument.hostContext(scheme: colorScheme == .dark ? .dark : .light))
            }
        }
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: AppDocument.handlerName)
        view.stopLoading()
    }

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
        weak var view: WKWebView?
        var parent: AppWebView?
        var ready = false
        var appearance: String?

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, let text = message.body as? String,
                let incoming = try? JSONDecoder().decode(JSONValue.self, from: Data(text.utf8)),
                incoming["jsonrpc"] == "2.0", let method = incoming["method"]?.string
            else { return }
            let params = incoming["params"]?.object ?? [:]
            guard let id = incoming["id"] else { return received(method, params) }
            Task {
                do {
                    let result = try await parent?.request(method, params) ?? [:]
                    post(["jsonrpc": "2.0", "id": id, "result": result])
                } catch let error as AppBridgeError {
                    post(["jsonrpc": "2.0", "id": id, "error": ["code": .number(Double(error.code)), "message": .string(error.message)]])
                } catch {
                    post(["jsonrpc": "2.0", "id": id, "error": ["code": -32000, "message": .string(error.localizedDescription)]])
                }
            }
        }

        private func received(_ method: String, _ params: [String: JSONValue]) {
            switch method {
            case "ui/notifications/initialized":
                ready = true
                if let input = parent?.toolInput { notify("ui/notifications/tool-input", ["arguments": input]) }
                if let result = parent?.toolResult { notify("ui/notifications/tool-result", result) }
                capture(after: .seconds(1))
            case "ui/notifications/size-changed":
                if let height = params["height"]?.number {
                    parent?.resized(CGFloat(height))
                    capture(after: .milliseconds(400))
                }
            default:
                break
            }
        }

        func notify(_ method: String, _ params: JSONValue) {
            post(["jsonrpc": "2.0", "method": .string(method), "params": params])
        }

        private func post(_ message: JSONValue) {
            guard let data = try? JSONEncoder().encode(message), let json = String(data: data, encoding: .utf8) else { return }
            view?.evaluateJavaScript("window.__opencompanyHost && window.__opencompanyHost.deliver(\(json))")
        }

        private func capture(after delay: Duration) {
            Task {
                try? await Task.sleep(for: delay)
                guard let view, let key = parent?.key, view.bounds.height > 0 else { return }
                if let image = try? await view.takeSnapshot(configuration: nil) {
                    AppFrameBudget.shared.keep(image, for: key)
                }
            }
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard action.targetFrame?.isMainFrame != false else { return .allow }
            return action.request.url?.scheme == "about" ? .allow : .cancel
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for action: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            nil
        }
    }
}

final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: (any WKScriptMessageHandler)?

    init(_ target: any WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

enum AppDocument {
    static let handlerName = "opencompanyApp"

    static let shim = """
        (() => {
          const handler = window.webkit.messageHandlers.\(handlerName);
          const send = (message) => handler.postMessage(JSON.stringify(message));
          Object.defineProperty(window, 'postMessage', { value: (message) => send(message), writable: false });
          Object.defineProperty(window, '__opencompanyHost', {
            value: Object.freeze({
              deliver(message) {
                window.dispatchEvent(new MessageEvent('message', { data: message, source: window }));
              },
            }),
            writable: false,
          });
        })();
        """

    static func html(_ html: String, policy: AppResource.Policy) -> String {
        let assets = policy.resourceDomains.joined(separator: " ")
        func sources(_ domains: [String]) -> String { domains.isEmpty ? "'none'" : domains.joined(separator: " ") }
        let directives = [
            "default-src 'none'",
            "script-src 'unsafe-inline' \(assets)",
            "style-src 'unsafe-inline' \(assets)",
            "img-src data: blob: \(assets)",
            "font-src data: \(assets)",
            "media-src data: blob: \(assets)",
            "connect-src \(sources(policy.connectDomains))",
            "frame-src \(sources(policy.frameDomains))",
            "base-uri 'none'",
            "form-action 'none'",
        ].joined(separator: "; ")
        let escaped = directives.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "\"", with: "&quot;")
        let meta = "<meta http-equiv=\"Content-Security-Policy\" content=\"\(escaped)\">"
        let viewport = "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, maximum-scale=1\">"
        let body = html.replacingOccurrences(of: "^\\s*<!doctype[^>]*>", with: "", options: [.regularExpression, .caseInsensitive])
        return "<!doctype html>\(meta)\(viewport)\(body)"
    }

    @MainActor
    static func hostContext(scheme: UIUserInterfaceStyle) -> JSONValue {
        let traits = UITraitCollection(userInterfaceStyle: scheme == .dark ? .dark : .light)
        func hex(_ color: Color) -> JSONValue {
            var red: CGFloat = 0
            var green: CGFloat = 0
            var blue: CGFloat = 0
            var alpha: CGFloat = 0
            UIColor(color).resolvedColor(with: traits).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
            let value = String(format: "#%02x%02x%02x", Int(red * 255), Int(green * 255), Int(blue * 255))
            return .string(value)
        }
        let body = UIFont.preferredFont(forTextStyle: .body).pointSize
        return [
            "theme": scheme == .dark ? "dark" : "light",
            "displayMode": "inline",
            "availableDisplayModes": ["inline"],
            "locale": .string(Locale.current.identifier(.bcp47)),
            "timeZone": .string(TimeZone.current.identifier),
            "platform": "mobile",
            "styles": [
                "variables": [
                    "--color-background-primary": hex(.ocBackground),
                    "--color-background-secondary": hex(.ocMuted),
                    "--color-text-primary": hex(.ocForeground),
                    "--color-text-secondary": hex(.ocMutedForeground),
                    "--color-border-primary": hex(.ocBorder),
                    "--color-ring-primary": hex(.ocBorder),
                    "--border-radius-md": "10px",
                    "--font-sans": "-apple-system, system-ui, sans-serif",
                    "--font-text-md-size": .string("\(Int(body))px"),
                ],
            ],
        ]
    }
}
