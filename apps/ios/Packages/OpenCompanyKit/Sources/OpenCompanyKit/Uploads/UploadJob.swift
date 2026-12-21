import Foundation

public struct UploadJob: Codable, Hashable, Sendable, Identifiable {
    public enum Failure: String, Codable, Sendable {
        case tooLarge, rejected, unreachable
    }

    public var id: String
    public var session: String
    public var accountId: String
    public var workspaceId: String
    public var documentId: String?
    public var name: String
    public var contentType: String
    public var size: Int
    public var width: Int?
    public var height: Int?
    public var fileId: String?
    public var failure: Failure?
    public var createdAt: Date

    public var attachment: DraftAttachment {
        DraftAttachment(id: id, name: name, contentType: contentType, size: size, width: width, height: height, fileId: fileId)
    }

    public var isPending: Bool { fileId == nil && failure == nil }
}

public enum UploadStore {
    static var root: URL {
        AppGroup.container.appending(path: "Uploads", directoryHint: .isDirectory)
    }

    static func folder(_ id: String) -> URL {
        root.appending(path: id, directoryHint: .isDirectory)
    }

    public static func file(_ id: String) -> URL {
        folder(id).appending(path: "file")
    }

    static func body(_ id: String) -> URL {
        folder(id).appending(path: "body")
    }

    private static func record(_ id: String) -> URL {
        folder(id).appending(path: "job.json")
    }

    public static func job(_ id: String) -> UploadJob? {
        guard let data = try? Data(contentsOf: record(id)) else { return nil }
        return try? JSONDecoder.api.decode(UploadJob.self, from: data)
    }

    public static func jobs() -> [UploadJob] {
        let folders = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
        return folders.compactMap { job($0.lastPathComponent) }
    }

    static func save(_ job: UploadJob) {
        guard let data = try? JSONEncoder.api.encode(job) else { return }
        try? data.write(to: record(job.id), options: .atomic)
    }

    static func update(_ id: String, _ change: (inout UploadJob) -> Void) -> UploadJob? {
        guard var job = job(id) else { return nil }
        change(&job)
        save(job)
        return job
    }

    public static func remove(_ ids: some Sequence<String>) {
        for id in ids {
            try? FileManager.default.removeItem(at: folder(id))
        }
    }

    public static func sweep(olderThan age: TimeInterval = 7 * 24 * 60 * 60) {
        let cutoff = Date.now.addingTimeInterval(-age)
        remove(jobs().filter { $0.createdAt < cutoff }.map(\.id))
    }
}
