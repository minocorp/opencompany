import ObjectiveC
import OpenCompanyKit
import SwiftUI
import UIKit
import WebKit

@MainActor
@Observable
final class PageEditor {
    static let handlerName = "opencompanyEditor"
    static let fileScheme = "opencompany-file"

    enum Sync: String {
        case connecting, connected, synced, offline
    }

    enum Picking: Identifiable {
        case image, issue, person

        var id: Self { self }
    }

    struct Peer: Hashable, Identifiable {
        var id: String
        var name: String
        var color: String
    }

    let documentId: String
    let client: APIClient
    var ready = false
    var marks: Set<String> = []
    var block = "paragraph"
    var canUndo = false
    var canRedo = false
    var mention: String?
    var sync = Sync.connecting
    var unsynced = false
    var peers: [Peer] = []
    var failure: String?
    var notice: String?
    var picking: Picking?
    var uploading = 0
    var people: [Member] = []
    @ObservationIgnored weak var webView: WKWebView?
    @ObservationIgnored var onOpenLink: ((URL) -> Void)?
    @ObservationIgnored var handshake: (() -> JSONValue)?
    @ObservationIgnored lazy var sockets = EditorSockets(editor: self)

    init(documentId: String, client: APIClient) {
        self.documentId = documentId
        self.client = client
    }

    var address: URL {
        client.url("embed/editor/\(documentId)")
    }

    var candidates: [Member] {
        guard let mention else { return [] }
        let needle = mention.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
        return Array(
            people.filter { member in
                needle.isEmpty
                    || member.name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).contains(needle)
                    || member.handle.hasPrefix(needle)
            }
            .prefix(8)
        )
    }

    func receive(_ message: JSONValue) {
        guard let type = message["type"]?.string else { return }
        switch type {
        case "ready":
            guard message["version"]?.string == "opencompany-editor/1", let handshake else {
                failure = String(localized: "This server’s editor is a different version. Update the app or edit in the browser.")
                return
            }
            send(handshake())
        case "state":
            ready = true
            marks = Set(message["marks"]?.strings ?? [])
            block = message["block"]?.string ?? "paragraph"
            canUndo = message["canUndo"]?.bool ?? false
            canRedo = message["canRedo"]?.bool ?? false
        case "mention":
            mention = message["query"]?.string
        case "openLink":
            if let text = message["url"]?.string, let url = URL(string: text) { onOpenLink?(url) }
        case "sync":
            sync = message["status"]?.string.flatMap(Sync.init(rawValue:)) ?? .connecting
            unsynced = (message["unsynced"]?.number ?? 0) > 0
            if sync != .connecting { ready = true }
        case "peers":
            peers = (message["peers"]?.array ?? []).compactMap { peer in
                guard let id = peer["id"]?.string, let name = peer["name"]?.string else { return nil }
                return Peer(id: id, name: name, color: peer["color"]?.string ?? "")
            }
        case "error":
            failure = message["message"]?.string
        case "socket.open":
            guard let id = message["id"]?.string, let text = message["url"]?.string else { return }
            sockets.open(id: id, url: text, protocols: message["protocols"]?.strings ?? [])
        case "socket.send":
            guard let id = message["id"]?.string, let data = message["data"]?.string.flatMap({ Data(base64Encoded: $0) }) else { return }
            sockets.send(id: id, data: data)
        case "socket.close":
            guard let id = message["id"]?.string else { return }
            sockets.close(id: id, code: message["code"]?.number.map(Int.init), reason: message["reason"]?.string)
        default:
            break
        }
    }

    func send(_ message: JSONValue) {
        guard let data = try? JSONEncoder().encode(message), let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.opencompanyEditor && window.opencompanyEditor.receive(\(json))")
    }

    func format(_ command: String) {
        send(["type": "format", "command": .string(command)])
    }

    func insert(_ member: Member) {
        send(["type": "insertMention", "user": ["id": .string(member.userId), "name": .string(member.name)]])
        mention = nil
    }

    func insert(_ issue: Issue) {
        send(["type": "insertIssue", "issue": ["id": .string(issue.id), "identifier": .string(issue.identifier), "title": .string(issue.title)]])
    }

    func insertImage(id: String, name: String) {
        send(["type": "insertImage", "file": ["id": .string(id), "name": .string(name)]])
    }

    func command(_ type: String) {
        send(["type": .string(type)])
    }

    func appearance(scheme: ColorScheme) -> JSONValue {
        [
            "scheme": scheme == .dark ? "dark" : "light",
            "textSize": .number(Double(UIFont.preferredFont(forTextStyle: .body).pointSize.rounded())),
        ]
    }

    func stop() {
        sockets.closeAll()
    }
}

@MainActor
final class EditorSockets: NSObject, URLSessionWebSocketDelegate {
    private weak var editor: PageEditor?
    private var tasks: [String: URLSessionWebSocketTask] = [:]
    private lazy var session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)

    init(editor: PageEditor) {
        self.editor = editor
    }

    func open(id: String, url text: String, protocols: [String]) {
        guard let editor, let url = URL(string: text), allowed(url, server: editor.client.server) else {
            editor?.send(["type": "socket.error", "id": .string(id)])
            return
        }
        var request = editor.client.authorized(URLRequest(url: url))
        if !protocols.isEmpty { request.setValue(protocols.joined(separator: ", "), forHTTPHeaderField: "Sec-WebSocket-Protocol") }
        let task = session.webSocketTask(with: request)
        task.taskDescription = id
        tasks[id] = task
        task.resume()
        listen(task, id: id)
    }

    func send(id: String, data: Data) {
        tasks[id]?.send(.data(data)) { _ in }
    }

    func close(id: String, code: Int?, reason: String?) {
        guard let task = tasks.removeValue(forKey: id) else { return }
        task.cancel(with: URLSessionWebSocketTask.CloseCode(rawValue: code ?? 1000) ?? .normalClosure, reason: reason.map { Data($0.utf8) })
    }

    func closeAll() {
        for task in tasks.values { task.cancel(with: .goingAway, reason: nil) }
        tasks = [:]
        session.invalidateAndCancel()
    }

    private func allowed(_ url: URL, server: URL) -> Bool {
        let schemes = server.scheme == "https" ? ["wss"] : ["ws", "wss"]
        return schemes.contains(url.scheme ?? "") && url.host() == server.host() && url.port == server.port && url.path() == "/collaboration"
    }

    private func listen(_ task: URLSessionWebSocketTask, id: String) {
        task.receive { [weak self] result in
            MainActor.assumeIsolated {
                guard let self, self.tasks[id] === task else { return }
                switch result {
                case .success(let message):
                    let data: Data = switch message {
                    case .data(let data): data
                    case .string(let text): Data(text.utf8)
                    @unknown default: Data()
                    }
                    self.editor?.send(["type": "socket.message", "id": .string(id), "data": .string(data.base64EncodedString())])
                    self.listen(task, id: id)
                case .failure:
                    self.tasks[id] = nil
                    self.editor?.send(["type": "socket.error", "id": .string(id)])
                }
            }
        }
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        let id = webSocketTask.taskDescription ?? ""
        MainActor.assumeIsolated {
            guard self.tasks[id] === webSocketTask else { return }
            self.editor?.send(["type": "socket.opened", "id": .string(id)])
        }
    }

    nonisolated func urlSession(
        _ session: URLSession,
        webSocketTask: URLSessionWebSocketTask,
        didCloseWith closeCode: URLSessionWebSocketTask.CloseCode,
        reason: Data?
    ) {
        let id = webSocketTask.taskDescription ?? ""
        let text = reason.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        MainActor.assumeIsolated {
            guard self.tasks.removeValue(forKey: id) != nil else { return }
            self.editor?.send(["type": "socket.closed", "id": .string(id), "code": .number(Double(closeCode.rawValue)), "reason": .string(text)])
        }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
        let id = task.taskDescription ?? ""
        MainActor.assumeIsolated {
            guard self.tasks.removeValue(forKey: id) != nil else { return }
            self.editor?.send(["type": "socket.error", "id": .string(id)])
        }
    }
}

@MainActor
final class EditorFiles: NSObject, WKURLSchemeHandler {
    private let client: APIClient
    private var running: [ObjectIdentifier: Task<Void, Never>] = [:]

    init(client: APIClient) {
        self.client = client
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let key = ObjectIdentifier(task)
        guard let url = task.request.url, url.path().hasPrefix("/files/") else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        var components = URLComponents(url: client.server, resolvingAgainstBaseURL: false)
        components?.percentEncodedPath = url.path(percentEncoded: true)
        components?.percentEncodedQuery = url.query(percentEncoded: true)
        guard let target = components?.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let request = client.authorized(URLRequest(url: target))
        running[key] = Task {
            do {
                let (data, response) = try await URLSession.shared.data(for: request)
                guard running.removeValue(forKey: key) != nil else { return }
                let status = (response as? HTTPURLResponse)?.statusCode ?? 500
                let headers = ["Content-Type": response.mimeType ?? "application/octet-stream", "Cache-Control": "max-age=3600"]
                if let answer = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) {
                    task.didReceive(answer)
                }
                task.didReceive(data)
                task.didFinish()
            } catch {
                guard running.removeValue(forKey: key) != nil else { return }
                task.didFailWithError(error)
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        running.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }
}

final class EditorWebView: WKWebView {
    var accessory: UIView?
    private var installed = false

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil, !installed else { return }
        installed = true
        installAccessory()
    }

    private func installAccessory() {
        guard let content = scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
        let base: AnyClass = type(of: content)
        let name = "\(NSStringFromClass(base))_OpenCompanyEditor"
        if let existing = NSClassFromString(name) {
            object_setClass(content, existing)
            return
        }
        guard let subclass = objc_allocateClassPair(base, name, 0) else { return }
        let accessory: @convention(block) (AnyObject) -> UIView? = { object in
            MainActor.assumeIsolated {
                var view = (object as? UIView)?.superview
                while let current = view {
                    if let web = current as? EditorWebView { return web.accessory }
                    view = current.superview
                }
                return nil
            }
        }
        let selector = #selector(getter: UIResponder.inputAccessoryView)
        guard let method = class_getInstanceMethod(UIResponder.self, selector) else { return }
        class_addMethod(subclass, selector, imp_implementationWithBlock(accessory), method_getTypeEncoding(method))
        objc_registerClassPair(subclass)
        object_setClass(content, subclass)
    }
}

struct EditorSurface: UIViewRepresentable {
    var editor: PageEditor
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    func makeCoordinator() -> Coordinator {
        Coordinator(editor: editor)
    }

    func makeUIView(context: Context) -> EditorWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.setURLSchemeHandler(EditorFiles(client: editor.client), forURLScheme: PageEditor.fileScheme)
        configuration.userContentController.add(WeakHandler(context.coordinator), name: PageEditor.handlerName)
        configuration.dataDetectorTypes = []
        let view = EditorWebView(frame: .zero, configuration: configuration)
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.keyboardDismissMode = .interactive
        view.allowsLinkPreview = false
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        #if DEBUG
            view.isInspectable = true
        #endif
        view.accessory = EditorAccessory(editor: editor)
        editor.webView = view
        context.coordinator.appearance = "\(colorScheme)-\(dynamicTypeSize)"
        view.load(URLRequest(url: editor.address))
        return view
    }

    func updateUIView(_ view: EditorWebView, context: Context) {
        let appearance = "\(colorScheme)-\(dynamicTypeSize)"
        guard context.coordinator.appearance != appearance else { return }
        context.coordinator.appearance = appearance
        var message = editor.appearance(scheme: colorScheme)
        if case .object(var fields) = message {
            fields["type"] = "appearance"
            message = .object(fields)
        }
        editor.send(message)
    }

    static func dismantleUIView(_ view: EditorWebView, coordinator: Coordinator) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: PageEditor.handlerName)
        coordinator.editor.stop()
    }

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
        let editor: PageEditor
        var appearance = ""

        init(editor: PageEditor) {
            self.editor = editor
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, JSONSerialization.isValidJSONObject(message.body),
                let data = try? JSONSerialization.data(withJSONObject: message.body),
                let value = try? JSONDecoder().decode(JSONValue.self, from: data)
            else { return }
            editor.receive(value)
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url else { return .cancel }
            if action.targetFrame?.isMainFrame == false { return url.scheme == "about" ? .allow : .cancel }
            if url.host() == editor.address.host(), url.path() == editor.address.path() { return .allow }
            if action.navigationType == .linkActivated { editor.onOpenLink?(url) }
            return .cancel
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
            editor.failure = error.localizedDescription
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
            editor.failure = error.localizedDescription
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            editor.sockets.closeAll()
            editor.sockets = EditorSockets(editor: editor)
            webView.reload()
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for action: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = action.request.url { editor.onOpenLink?(url) }
            return nil
        }
    }
}

final class EditorAccessory: UIInputView {
    private var host: UIHostingController<EditorToolbar>?

    init(editor: PageEditor) {
        super.init(frame: CGRect(x: 0, y: 0, width: 0, height: 52), inputViewStyle: .keyboard)
        allowsSelfSizing = true
        let host = UIHostingController(rootView: EditorToolbar(editor: editor))
        host.view.backgroundColor = .clear
        host.view.translatesAutoresizingMaskIntoConstraints = false
        host.sizingOptions = .intrinsicContentSize
        addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.leadingAnchor.constraint(equalTo: leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: trailingAnchor),
            host.view.topAnchor.constraint(equalTo: topAnchor),
            host.view.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
            host.view.heightAnchor.constraint(equalToConstant: 52),
        ])
        self.host = host
    }

    required init?(coder: NSCoder) {
        nil
    }
}
