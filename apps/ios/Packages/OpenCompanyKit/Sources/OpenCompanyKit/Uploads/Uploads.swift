import Foundation
import Observation
import Synchronization

public final class Uploads: NSObject, URLSessionDataDelegate, Sendable {
    public static let appIdentifier = "ai.minocorp.opencompany.uploads"
    public static let shareIdentifier = "ai.minocorp.opencompany.uploads.share"

    public static let app = Uploads(identifier: appIdentifier)

    private struct State {
        var session: URLSession?
        var responses: [Int: Data] = [:]
        var eventsFinished: (@Sendable () -> Void)?
        var onFinish: (@Sendable (UploadJob) -> Void)?
    }

    public let identifier: String
    private let state = Mutex(State())

    public init(identifier: String) {
        self.identifier = identifier
    }

    public var onFinish: (@Sendable (UploadJob) -> Void)? {
        get { state.withLock { $0.onFinish } }
        set { state.withLock { $0.onFinish = newValue } }
    }

    private var session: URLSession {
        state.withLock { state in
            if let session = state.session { return session }
            let configuration = URLSessionConfiguration.background(withIdentifier: identifier)
            configuration.sharedContainerIdentifier = AppGroup.identifier
            configuration.sessionSendsLaunchEvents = true
            configuration.isDiscretionary = false
            let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
            state.session = session
            return session
        }
    }

    public func connect(whenFinished finished: @escaping @Sendable () -> Void) {
        state.withLock { $0.eventsFinished = finished }
        _ = session
    }

    @discardableResult
    public func stage(_ file: PreparedFile, account: Account, workspaceId: String, documentId: String? = nil) throws -> UploadJob {
        let id = UUID().uuidString.lowercased()
        let manager = FileManager.default
        try manager.createDirectory(at: UploadStore.folder(id), withIntermediateDirectories: true)
        do {
            try manager.moveItem(at: file.url, to: UploadStore.file(id))
        } catch {
            try manager.copyItem(at: file.url, to: UploadStore.file(id))
        }
        let job = UploadJob(
            id: id,
            session: identifier,
            accountId: account.id,
            workspaceId: workspaceId,
            documentId: documentId,
            name: file.name,
            contentType: file.contentType,
            size: file.size,
            width: file.width,
            height: file.height,
            fileId: nil,
            failure: nil,
            createdAt: .now
        )
        UploadStore.save(job)
        try start(job)
        Task { @MainActor in UploadMonitor.shared.track(job) }
        return job
    }

    public func retry(_ id: String) {
        guard let job = UploadStore.update(id, { $0.failure = nil; $0.session = identifier }) else { return }
        try? start(job)
        Task { @MainActor in UploadMonitor.shared.track(job) }
    }

    public func cancel(_ ids: [String]) async {
        let doomed = Set(ids)
        for task in await session.allTasks where doomed.contains(task.taskDescription ?? "") {
            task.cancel()
        }
        UploadStore.remove(ids)
        await MainActor.run { UploadMonitor.shared.forget(ids) }
    }

    public func resume() async {
        let running = Set(await session.allTasks.compactMap(\.taskDescription))
        for job in UploadStore.jobs() where job.session == identifier && job.fileId == nil && !running.contains(job.id) {
            guard job.failure == nil || job.failure == .unreachable else { continue }
            retry(job.id)
        }
    }

    private func start(_ job: UploadJob) throws {
        guard let account = AccountStore.shared.accounts().first(where: { $0.id == job.accountId }),
            let token = AccountStore.shared.token(for: account),
            let url = URL(string: "/api/workspaces/\(job.workspaceId)/files", relativeTo: account.server)
        else { throw PreparationError.signedOut }
        let boundary = "opencompany-\(job.id)"
        if !FileManager.default.fileExists(atPath: UploadStore.body(job.id).path(percentEncoded: false)) {
            try Self.writeBody(for: job, boundary: boundary)
        }
        var request = URLRequest(url: url.absoluteURL)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let task = session.uploadTask(with: request, fromFile: UploadStore.body(job.id))
        task.taskDescription = job.id
        task.resume()
    }

    static func writeBody(for job: UploadJob, boundary: String) throws {
        let url = UploadStore.body(job.id)
        FileManager.default.createFile(atPath: url.path(percentEncoded: false), contents: nil)
        let output = try FileHandle(forWritingTo: url)
        defer { try? output.close() }
        func text(_ value: String) throws {
            try output.write(contentsOf: Data(value.utf8))
        }
        let fields: [(String, String?)] = [
            ("width", job.width.map(String.init)),
            ("height", job.height.map(String.init)),
            ("documentId", job.documentId),
        ]
        for case let (name, value?) in fields {
            try text("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n")
        }
        let filename = job.name.replacingOccurrences(of: "\"", with: "%22")
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "")
        try text("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(filename)\"\r\n")
        try text("Content-Type: \(job.contentType)\r\n\r\n")
        let input = try FileHandle(forReadingFrom: UploadStore.file(job.id))
        defer { try? input.close() }
        while let chunk = try input.read(upToCount: 1 << 20), !chunk.isEmpty {
            try output.write(contentsOf: chunk)
        }
        try text("\r\n--\(boundary)--\r\n")
    }

    public func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didSendBodyData bytesSent: Int64,
        totalBytesSent: Int64,
        totalBytesExpectedToSend: Int64
    ) {
        guard let id = task.taskDescription, totalBytesExpectedToSend > 0 else { return }
        let fraction = Double(totalBytesSent) / Double(totalBytesExpectedToSend)
        Task { @MainActor in UploadMonitor.shared.progress[id] = min(fraction, 0.99) }
    }

    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        state.withLock { $0.responses[dataTask.taskIdentifier, default: Data()].append(data) }
    }

    public func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
        let data = state.withLock { $0.responses.removeValue(forKey: task.taskIdentifier) } ?? Data()
        guard let id = task.taskDescription else { return }
        if (error as? URLError)?.code == .cancelled { return }
        let status = (task.response as? HTTPURLResponse)?.statusCode ?? 0
        let uploaded = error == nil && (200..<300).contains(status) ? try? JSONDecoder.api.decode(Attachment.self, from: data) : nil
        let job = UploadStore.update(id) { job in
            if let uploaded {
                job.fileId = uploaded.id
                job.failure = nil
            } else if status == 413 {
                job.failure = .tooLarge
            } else if (400..<500).contains(status) {
                job.failure = .rejected
            } else {
                job.failure = .unreachable
            }
        }
        guard let job else { return }
        if job.fileId != nil { try? FileManager.default.removeItem(at: UploadStore.body(id)) }
        Task { @MainActor in UploadMonitor.shared.track(job) }
        onFinish?(job)
    }

    public func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        let finished = state.withLock { state in
            defer { state.eventsFinished = nil }
            return state.eventsFinished
        }
        DispatchQueue.main.async { finished?() }
    }
}

@MainActor
@Observable
public final class UploadMonitor {
    public static let shared = UploadMonitor()

    public var progress: [String: Double] = [:]
    public private(set) var jobs: [String: UploadJob] = [:]

    public func job(_ id: String) -> UploadJob? {
        jobs[id] ?? UploadStore.job(id)
    }

    public func fraction(_ id: String) -> Double {
        if job(id)?.fileId != nil { return 1 }
        return progress[id] ?? 0
    }

    func track(_ job: UploadJob) {
        jobs[job.id] = job
        if job.fileId != nil { progress[job.id] = 1 }
        if job.failure != nil { progress[job.id] = nil }
    }

    func forget(_ ids: [String]) {
        for id in ids {
            jobs[id] = nil
            progress[id] = nil
        }
    }
}
