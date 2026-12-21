import CoreGraphics
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers
@testable import OpenCompanyKit

struct UploadTests {
    private func picture(width: Int, height: Int, type: UTType, properties: [CFString: Any] = [:]) throws -> Data {
        let context = try #require(
            CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            )
        )
        context.setFillColor(red: 0.9, green: 0.4, blue: 0.1, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        let image = try #require(context.makeImage())
        let data = NSMutableData()
        let destination = try #require(CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil))
        CGImageDestinationAddImage(destination, image, properties as CFDictionary)
        #expect(CGImageDestinationFinalize(destination))
        return data as Data
    }

    private func properties(of url: URL) throws -> [CFString: Any] {
        let source = try #require(CGImageSourceCreateWithURL(url as CFURL, nil))
        return try #require(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any])
    }

    @Test func photosLoseLocationAndKeepTheirOrientation() throws {
        let data = try picture(width: 300, height: 200, type: .jpeg, properties: [
            kCGImagePropertyOrientation: 6,
            kCGImagePropertyGPSDictionary: [kCGImagePropertyGPSLatitude: 37.5, kCGImagePropertyGPSLongitude: 127.0],
        ])
        let prepared = try MediaPreparation.image(data, name: "IMG_0001.HEIC", type: .heic, limit: nil)
        defer { try? FileManager.default.removeItem(at: prepared.url) }
        #expect(prepared.name == "IMG_0001.jpg")
        #expect(prepared.contentType == "image/jpeg")
        #expect(prepared.width == 200)
        #expect(prepared.height == 300)
        let written = try properties(of: prepared.url)
        #expect(written[kCGImagePropertyGPSDictionary] == nil)
        #expect((written[kCGImagePropertyOrientation] as? Int ?? 1) == 1)
        #expect(written[kCGImagePropertyPixelWidth] as? Int == 200)
    }

    @Test func largePhotosShrinkToTheLongestSide() throws {
        let data = try picture(width: 6000, height: 1500, type: .jpeg)
        let prepared = try MediaPreparation.image(data, name: "wide.jpg", type: .jpeg, limit: nil)
        defer { try? FileManager.default.removeItem(at: prepared.url) }
        #expect(prepared.width == MediaPreparation.longestSide)
        #expect(prepared.height == 1024)
    }

    @Test func pngsAreSentAsTheyAre() throws {
        let data = try picture(width: 40, height: 30, type: .png)
        let prepared = try MediaPreparation.image(data, name: "diagram.png", type: .png, limit: nil)
        defer { try? FileManager.default.removeItem(at: prepared.url) }
        #expect(prepared.name == "diagram.png")
        #expect(prepared.contentType == "image/png")
        #expect(prepared.size == data.count)
        #expect(prepared.width == 40 && prepared.height == 30)
    }

    @Test func filesOverTheLimitAreRefused() throws {
        let data = try picture(width: 40, height: 30, type: .png)
        #expect(throws: PreparationError.tooLarge(limit: 10)) {
            try MediaPreparation.image(data, name: "diagram.png", type: .png, limit: 10)
        }
        #expect(throws: PreparationError.unreadable) {
            try MediaPreparation.image(Data("not an image".utf8), name: "x.jpg", type: .jpeg, limit: nil)
        }
    }

    @Test func renamesKeepTheBaseName() {
        #expect(MediaPreparation.rename("clip.MOV", to: "mp4") == "clip.mp4")
        #expect(MediaPreparation.rename("", to: "jpg") == "Photo.jpg")
    }

    private func job(_ id: String, name: String = "notes \"v2\".txt", createdAt: Date = .now) -> UploadJob {
        UploadJob(
            id: id, session: Uploads.appIdentifier, accountId: "a", workspaceId: "w", documentId: "d1",
            name: name, contentType: "text/plain", size: 5, width: nil, height: nil, fileId: nil, failure: nil,
            createdAt: createdAt
        )
    }

    private func stage(_ job: UploadJob, contents: String) throws {
        try FileManager.default.createDirectory(at: UploadStore.folder(job.id), withIntermediateDirectories: true)
        try Data(contents.utf8).write(to: UploadStore.file(job.id))
        UploadStore.save(job)
    }

    @Test func writesAMultipartBody() throws {
        let upload = job("test-\(UUID().uuidString)")
        defer { UploadStore.remove([upload.id]) }
        try stage(upload, contents: "hello")
        try Uploads.writeBody(for: upload, boundary: "b")
        let body = try String(contentsOf: UploadStore.body(upload.id), encoding: .utf8)
        #expect(body == """
            --b\r\nContent-Disposition: form-data; name="documentId"\r\n\r\nd1\r\n\
            --b\r\nContent-Disposition: form-data; name="file"; filename="notes %22v2%22.txt"\r\n\
            Content-Type: text/plain\r\n\r\nhello\r\n--b--\r\n
            """)
    }

    @Test func keepsJobsAcrossLaunchesAndSweepsOldOnes() throws {
        let fresh = job("test-\(UUID().uuidString)")
        let stale = job("test-\(UUID().uuidString)", createdAt: .now.addingTimeInterval(-8 * 24 * 60 * 60))
        defer { UploadStore.remove([fresh.id, stale.id]) }
        try stage(fresh, contents: "a")
        try stage(stale, contents: "b")
        let failed = UploadStore.update(fresh.id) { $0.failure = .unreachable }
        #expect(failed?.isPending == false)
        #expect(UploadStore.job(fresh.id)?.failure == .unreachable)
        UploadStore.sweep()
        #expect(UploadStore.job(fresh.id) != nil)
        #expect(UploadStore.job(stale.id) == nil)
    }
}
