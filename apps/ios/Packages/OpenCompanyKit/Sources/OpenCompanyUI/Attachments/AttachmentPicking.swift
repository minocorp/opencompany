import OpenCompanyKit
import PhotosUI
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct AttachmentMenu: View {
    var tray: AttachmentTray
    @Environment(AccountSession.self) private var account
    @Environment(WorkspaceSession.self) private var session
    @State private var choosingPhotos = false
    @State private var photos: [PhotosPickerItem] = []
    @State private var capturing = false
    @State private var importing = false

    var body: some View {
        Menu {
            Button("Photos", systemImage: "photo.on.rectangle") { choosingPhotos = true }
            if UIImagePickerController.isSourceTypeAvailable(.camera) {
                Button("Camera", systemImage: "camera") { capturing = true }
            }
            Button("Files", systemImage: "folder") { importing = true }
            if UIPasteboard.general.hasImages {
                Button("Paste image", systemImage: "doc.on.clipboard", action: paste)
            }
        } label: {
            Image(systemName: "plus")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(tray.remaining == 0 ? Color.ocMutedForeground : Color.ocForeground)
                .frame(width: 34, height: 34)
                .contentShape(.circle)
        }
        .disabled(tray.remaining == 0)
        .accessibilityLabel("Attach")
        .photosPicker(
            isPresented: $choosingPhotos,
            selection: $photos,
            maxSelectionCount: max(1, tray.remaining),
            selectionBehavior: .ordered,
            matching: .any(of: [.images, .videos]),
            preferredItemEncoding: .current
        )
        .onChange(of: photos) { _, picked in
            guard !picked.isEmpty else { return }
            photos = []
            Task { await load(picked) }
        }
        .fullScreenCover(isPresented: $capturing) {
            CameraPicker { source in add([source]) }
                .ignoresSafeArea()
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            guard case .success(let urls) = result else { return }
            add(urls.compactMap { try? PickedFiles.copy($0, scoped: true) }.map(AttachmentTray.Source.picked))
        }
    }

    private func add(_ sources: [AttachmentTray.Source]) {
        guard !sources.isEmpty else { return }
        tray.add(sources, account: account, workspaceId: session.id)
    }

    private func load(_ picked: [PhotosPickerItem]) async {
        for item in picked {
            if item.supportedContentTypes.contains(where: { $0.conforms(to: .movie) }) {
                guard let movie = try? await item.loadTransferable(type: PickedMovie.self) else { continue }
                add([.video(movie.url, name: movie.url.lastPathComponent)])
            } else if let data = try? await item.loadTransferable(type: Data.self) {
                let type = item.supportedContentTypes.first { $0.conforms(to: .image) }
                add([.image(data, name: "Photo.\(type?.preferredFilenameExtension ?? "jpg")", type: type)])
            }
        }
    }

    private func paste() {
        let board = UIPasteboard.general
        if let data = board.data(forPasteboardType: UTType.png.identifier) {
            add([.image(data, name: "Pasted image.png", type: .png)])
        } else {
            add((board.images ?? []).compactMap { image in
                image.jpegData(compressionQuality: 0.95).map { .image($0, name: "Pasted image.jpg", type: .jpeg) }
            })
        }
    }
}

struct AttachmentTrayView: View {
    var tray: AttachmentTray

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !tray.isEmpty {
                ScrollView(.horizontal) {
                    HStack(spacing: 10) {
                        ForEach(tray.items) { item in
                            AttachmentTile(item: item) { tray.remove(item) }
                        }
                    }
                    .padding(.top, 8)
                    .padding(.trailing, 8)
                }
                .scrollIndicators(.hidden)
            }
            if let notice = tray.notice {
                Text(notice)
                    .font(.footnote)
                    .foregroundStyle(Color.ocDestructive)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .animation(.snappy(duration: 0.2), value: tray.items.map(\.id))
    }
}

private struct AttachmentTile: View {
    var item: AttachmentTray.Item
    var remove: () -> Void
    private var monitor: UploadMonitor { .shared }

    var body: some View {
        let job = item.jobId.flatMap { monitor.job($0) }
        UploadThumbnail(image: item.thumbnail, kind: item.kind, name: item.name, size: 56, dimmed: job?.fileId == nil) {
            if item.jobId == nil {
                ProgressView().tint(.white)
            } else if let job, job.failure != nil {
                Button {
                    Uploads.app.retry(job.id)
                } label: {
                    Image(systemName: "arrow.clockwise").font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .accessibilityLabel("Upload again")
            } else if let job, job.fileId == nil {
                UploadProgress(fraction: monitor.fraction(job.id))
            }
        }
        .overlay(alignment: .topTrailing) {
            Button(action: remove) {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 20))
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(.white, Color.black.opacity(0.7))
            }
            .buttonStyle(.plain)
            .offset(x: 7, y: -7)
            .accessibilityLabel("Remove \(item.name)")
        }
    }
}

struct UploadThumbnail<Status: View>: View {
    var image: UIImage?
    var kind: AttachmentTray.Kind
    var name: String
    var size: CGFloat
    var dimmed: Bool
    @ViewBuilder var status: Status

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Color.ocMuted
                VStack(spacing: 2) {
                    Image(systemName: kind == .file ? "doc" : "photo")
                        .font(.system(size: 18))
                    if kind == .file {
                        Text((name as NSString).pathExtension.uppercased())
                            .font(.system(size: 9, weight: .bold))
                            .lineLimit(1)
                    }
                }
                .foregroundStyle(Color.ocMutedForeground)
            }
            if kind == .video {
                Image(systemName: "play.fill")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(.white)
                    .shadow(radius: 2)
            }
            if dimmed {
                Color.black.opacity(0.32)
                status
            }
        }
        .frame(width: size, height: size)
        .clipShape(.rect(cornerRadius: 10, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Color.ocBorder, lineWidth: 0.5) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(name)
    }
}

struct UploadProgress: View {
    var fraction: Double

    var body: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.3), lineWidth: 3)
            Circle()
                .trim(from: 0, to: max(0.04, fraction))
                .stroke(.white, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.linear(duration: 0.2), value: fraction)
        }
        .frame(width: 24, height: 24)
        .accessibilityElement()
        .accessibilityLabel("Uploading")
        .accessibilityValue(Text(fraction, format: .percent.precision(.fractionLength(0))))
    }
}

struct AttachmentDrop: ViewModifier {
    var tray: AttachmentTray?
    @Environment(AccountSession.self) private var account
    @Environment(WorkspaceSession.self) private var session
    @State private var targeted = false

    func body(content: Content) -> some View {
        if let tray {
            content
                .dropDestination(for: DroppedFile.self) { files, _ in
                    guard !files.isEmpty else { return false }
                    tray.add(files.map { AttachmentTray.Source.picked($0.url) }, account: account, workspaceId: session.id)
                    return true
                } isTargeted: { targeted = $0 }
                .overlay {
                    if targeted {
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .strokeBorder(Color.ocInfo, style: StrokeStyle(lineWidth: 2, dash: [8, 6]))
                            .padding(6)
                            .allowsHitTesting(false)
                    }
                }
        } else {
            content
        }
    }
}

struct CameraPicker: UIViewControllerRepresentable {
    var captured: (AttachmentTray.Source) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.mediaTypes = [UTType.image.identifier, UTType.movie.identifier]
        picker.videoQuality = .typeHigh
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ picker: UIImagePickerController, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker

        init(_ parent: CameraPicker) {
            self.parent = parent
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let url = info[.mediaURL] as? URL, let copy = try? PickedFiles.copy(url, scoped: false) {
                parent.captured(.video(copy, name: "Video.mov"))
            } else if let image = info[.originalImage] as? UIImage, let data = image.jpegData(compressionQuality: 0.95) {
                parent.captured(.image(data, name: "Photo.jpg", type: .jpeg))
            }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }
    }
}
