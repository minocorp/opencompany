import AVKit
import OpenCompanyKit
import QuickLook
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct AttachmentList: View {
    var attachments: [Attachment]

    var body: some View {
        let media = attachments.filter { $0.isImage || $0.isVideo }
        let files = attachments.filter { !$0.isImage && !$0.isVideo }
        VStack(alignment: .leading, spacing: 6) {
            if !media.isEmpty { MediaGallery(media: media) }
            ForEach(files) { FileCard(attachment: $0) }
        }
    }
}

private struct ViewerPosition: Identifiable {
    var index: Int
    var id: Int { index }
}

struct MediaGallery: View {
    var media: [Attachment]
    @State private var viewing: ViewerPosition?

    private static let width: CGFloat = 280
    private static let height: CGFloat = 260
    private static let spacing: CGFloat = 4

    var body: some View {
        Group {
            if media.count == 1, let only = media.first {
                let ratio = CGFloat(only.aspectRatio ?? 4 / 3)
                let width = min(Self.width, Self.height * ratio)
                tile(0, width: width, height: width / ratio)
            } else {
                let side = (Self.width - Self.spacing) / 2
                let shown = Array(media.prefix(4).indices)
                LazyVGrid(columns: [GridItem(.fixed(side), spacing: Self.spacing), GridItem(.fixed(side))], alignment: .leading, spacing: Self.spacing) {
                    ForEach(shown, id: \.self) { index in
                        tile(index, width: side, height: side)
                            .overlay {
                                if index == 3, media.count > 4 {
                                    ZStack {
                                        Color.black.opacity(0.45)
                                        Text("+\(media.count - 4)").font(.title2.bold()).foregroundStyle(.white)
                                    }
                                    .allowsHitTesting(false)
                                }
                            }
                    }
                }
                .frame(width: Self.width, alignment: .leading)
            }
        }
        .fullScreenCover(item: $viewing) { position in
            MediaViewer(media: media, index: position.index)
        }
    }

    private func tile(_ index: Int, width: CGFloat, height: CGFloat) -> some View {
        let attachment = media[index]
        return Button {
            viewing = ViewerPosition(index: index)
        } label: {
            MediaTile(attachment: attachment)
                .frame(width: width, height: height)
        }
        .buttonStyle(.plain)
        .clipShape(.rect(cornerRadius: 12, style: .continuous))
        .accessibilityLabel(attachment.isVideo ? String(localized: "Video, \(attachment.name)") : attachment.name)
    }
}

private struct MediaTile: View {
    var attachment: Attachment
    @Environment(\.imageLoader) private var loader

    var body: some View {
        if attachment.isVideo {
            VideoPoster(attachment: attachment)
        } else {
            Color.ocMuted
                .overlay {
                    RemoteImage(url: loader?.url("files/\(attachment.id)/\(attachment.name)"), maxPixel: 720) {
                        Color.ocMuted
                    }
                }
                .clipped()
        }
    }
}

private struct VideoPoster: View {
    var attachment: Attachment
    @Environment(\.imageLoader) private var loader
    @State private var poster: UIImage?

    var body: some View {
        ZStack {
            Color.black
            if let poster {
                Image(uiImage: poster).resizable().scaledToFill()
            }
            Image(systemName: "play.fill")
                .font(.system(size: 20, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 48, height: 48)
                .background(.black.opacity(0.45), in: .circle)
        }
        .clipped()
        .task(id: attachment.id) {
            guard let loader, let url = try? await loader.download(attachment) else { return }
            poster = await AttachmentTray.frame(of: url)
        }
    }
}

struct MediaViewer: View {
    var media: [Attachment]
    @State var index: Int
    @Environment(\.dismiss) private var dismiss
    @Environment(\.imageLoader) private var loader
    @State private var drag: CGFloat = 0
    @State private var zoomed = false
    @State private var chrome = true
    @State private var shared: URL?

    var body: some View {
        ZStack {
            Color.black
                .opacity(1 - min(0.7, abs(drag) / 500))
                .ignoresSafeArea()
            TabView(selection: $index) {
                ForEach(media.indices, id: \.self) { position in
                    page(media[position])
                        .tag(position)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: media.count > 1 && chrome ? .automatic : .never))
            .ignoresSafeArea()
            .offset(y: drag)
            .simultaneousGesture(dismissal, including: zoomed ? .subviews : .all)
        }
        .overlay(alignment: .top) {
            if chrome {
                HStack {
                    Button("Close", systemImage: "xmark") { dismiss() }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.glass)
                        .buttonBorderShape(.circle)
                        .controlSize(.large)
                    Spacer()
                    if media.count > 1 {
                        Text("\(index + 1) of \(media.count)")
                            .font(.subheadline.weight(.semibold).monospacedDigit())
                            .foregroundStyle(.white)
                    }
                    Spacer()
                    Group {
                        if let shared {
                            ShareLink(item: shared) { Label("Share", systemImage: "square.and.arrow.up") }
                        } else {
                            Button("Share", systemImage: "square.and.arrow.up") {}.disabled(true)
                        }
                    }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    .controlSize(.large)
                }
                .padding(.horizontal, 16)
                .transition(.opacity)
                .opacity(1 - min(1, abs(drag) / 120))
            }
        }
        .animation(.easeOut(duration: 0.2), value: chrome)
        .statusBarHidden(!chrome)
        .preferredColorScheme(.dark)
        .task(id: index) {
            shared = nil
            guard media.indices.contains(index), let loader else { return }
            shared = try? await loader.download(media[index])
        }
    }

    @ViewBuilder
    private func page(_ attachment: Attachment) -> some View {
        if attachment.isVideo {
            VideoPage(attachment: attachment)
        } else {
            ImagePage(attachment: attachment, zoomed: $zoomed) { chrome.toggle() }
        }
    }

    private var dismissal: some Gesture {
        DragGesture(minimumDistance: 24)
            .onChanged { value in
                guard abs(value.translation.height) > abs(value.translation.width) else { return }
                drag = value.translation.height
            }
            .onEnded { value in
                if abs(value.translation.height) > 140 || abs(value.predictedEndTranslation.height) > 420 {
                    dismiss()
                } else {
                    withAnimation(.snappy) { drag = 0 }
                }
            }
    }
}

private struct ImagePage: View {
    var attachment: Attachment
    @Binding var zoomed: Bool
    var tapped: () -> Void
    @Environment(\.imageLoader) private var loader
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                ZoomableImage(image: image, zoomed: $zoomed, tapped: tapped)
            } else {
                ProgressView().tint(.white)
            }
        }
        .task(id: attachment.id) {
            guard let loader else { return }
            image = await loader.image(at: loader.url("files/\(attachment.id)/\(attachment.name)"), maxPixel: 3072)
        }
        .accessibilityElement()
        .accessibilityLabel(attachment.name)
        .accessibilityAddTraits(.isImage)
    }
}

private struct ZoomableImage: UIViewRepresentable {
    var image: UIImage
    @Binding var zoomed: Bool
    var tapped: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> UIScrollView {
        let scroll = UIScrollView()
        scroll.delegate = context.coordinator
        scroll.minimumZoomScale = 1
        scroll.maximumZoomScale = 5
        scroll.bouncesZoom = true
        scroll.showsVerticalScrollIndicator = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        scroll.backgroundColor = .clear
        let view = UIImageView(image: image)
        view.contentMode = .scaleAspectFit
        view.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(view)
        NSLayoutConstraint.activate([
            view.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
            view.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor),
            view.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            view.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            view.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
            view.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
        ])
        context.coordinator.imageView = view
        let double = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.zoom(_:)))
        double.numberOfTapsRequired = 2
        scroll.addGestureRecognizer(double)
        let single = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tap))
        single.require(toFail: double)
        scroll.addGestureRecognizer(single)
        return scroll
    }

    func updateUIView(_ scroll: UIScrollView, context: Context) {
        context.coordinator.parent = self
        if context.coordinator.imageView?.image !== image { context.coordinator.imageView?.image = image }
    }

    @MainActor
    final class Coordinator: NSObject, UIScrollViewDelegate {
        var parent: ZoomableImage?
        weak var imageView: UIImageView?

        func viewForZooming(in scrollView: UIScrollView) -> UIView? {
            imageView
        }

        func scrollViewDidZoom(_ scrollView: UIScrollView) {
            let zoomed = scrollView.zoomScale > 1.01
            if parent?.zoomed != zoomed { parent?.zoomed = zoomed }
        }

        @objc func zoom(_ gesture: UITapGestureRecognizer) {
            guard let scroll = gesture.view as? UIScrollView else { return }
            if scroll.zoomScale > 1.01 {
                scroll.setZoomScale(1, animated: true)
            } else {
                let point = gesture.location(in: imageView)
                let size = CGSize(width: scroll.bounds.width / 2.5, height: scroll.bounds.height / 2.5)
                scroll.zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2, width: size.width, height: size.height), animated: true)
            }
        }

        @objc func tap() {
            parent?.tapped()
        }
    }
}

private struct VideoPage: View {
    var attachment: Attachment
    @Environment(\.imageLoader) private var loader
    @State private var player: AVPlayer?
    @State private var failed = false

    var body: some View {
        ZStack {
            if let player {
                VideoPlayer(player: player)
                    .onDisappear { player.pause() }
            } else if failed {
                Label("The video couldn’t be loaded", systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.white)
            } else {
                ProgressView().tint(.white)
            }
        }
        .task(id: attachment.id) {
            guard let loader else { return }
            do {
                let url = try await loader.download(attachment)
                let player = AVPlayer(url: url)
                self.player = player
                player.play()
            } catch {
                failed = true
            }
        }
    }
}

struct FileCard: View {
    var attachment: Attachment
    @Environment(\.imageLoader) private var loader
    @State private var preview: URL?
    @State private var opening = false
    @State private var failed = false

    var body: some View {
        Button(action: open) {
            HStack(spacing: 10) {
                Image(systemName: symbol)
                    .font(.title3)
                    .foregroundStyle(Color.ocMutedForeground)
                    .frame(width: 28)
                VStack(alignment: .leading, spacing: 1) {
                    Text(attachment.name)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Color.ocForeground)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Text(failed ? String(localized: "Couldn’t open the file") : Int64(attachment.size).formatted(.byteCount(style: .file)))
                        .font(.caption)
                        .foregroundStyle(failed ? Color.ocDestructive : Color.ocMutedForeground)
                }
                Spacer(minLength: 4)
                if opening { ProgressView().controlSize(.small) }
            }
            .padding(10)
            .frame(maxWidth: 280, alignment: .leading)
            .background(Color.ocMuted, in: .rect(cornerRadius: 12, style: .continuous))
            .contentShape(.rect(cornerRadius: 12))
        }
        .buttonStyle(.plain)
        .disabled(opening)
        .quickLookPreview($preview)
        .accessibilityHint("Opens a preview")
    }

    private var symbol: String {
        let type = UTType(mimeType: attachment.contentType) ?? UTType(filenameExtension: (attachment.name as NSString).pathExtension)
        guard let type else { return "doc" }
        if type.conforms(to: .pdf) { return "doc.richtext" }
        if type.conforms(to: .archive) { return "doc.zipper" }
        if type.conforms(to: .audio) { return "waveform" }
        if type.conforms(to: .spreadsheet) { return "tablecells" }
        if type.conforms(to: .presentation) { return "rectangle.on.rectangle" }
        if type.conforms(to: .sourceCode) { return "chevron.left.forwardslash.chevron.right" }
        if type.conforms(to: .text) { return "doc.text" }
        return "doc"
    }

    private func open() {
        guard let loader else { return }
        opening = true
        failed = false
        Task {
            defer { opening = false }
            do {
                preview = try await loader.download(attachment)
            } catch {
                failed = true
            }
        }
    }
}

struct DraftAttachments: View {
    var attachments: [DraftAttachment]

    var body: some View {
        FlowLayout(spacing: 6) {
            ForEach(attachments) { attachment in
                DraftAttachmentTile(attachment: attachment)
            }
        }
    }
}

private struct DraftAttachmentTile: View {
    var attachment: DraftAttachment
    @State private var thumbnail: UIImage?
    private var monitor: UploadMonitor { .shared }

    var body: some View {
        let job = monitor.job(attachment.id)
        let uploaded = attachment.fileId != nil || job?.fileId != nil
        UploadThumbnail(image: thumbnail, kind: kind, name: attachment.name, size: 72, dimmed: !uploaded) {
            if job?.failure != nil {
                Image(systemName: "exclamationmark.circle.fill").font(.title3).foregroundStyle(.white)
            } else {
                UploadProgress(fraction: monitor.fraction(attachment.id))
            }
        }
        .task(id: attachment.id) {
            thumbnail = await Self.thumbnail(of: attachment, kind: kind)
        }
    }

    private var kind: AttachmentTray.Kind {
        attachment.isVideo ? .video : attachment.isImage ? .image : .file
    }

    @concurrent
    private nonisolated static func thumbnail(of attachment: DraftAttachment, kind: AttachmentTray.Kind) async -> UIImage? {
        let url = UploadStore.file(attachment.id)
        switch kind {
        case .image: return CGImageSourceCreateWithURL(url as CFURL, nil).flatMap(AttachmentTray.downsample)
        case .video: return await AttachmentTray.frame(of: url, type: attachment.contentType)
        case .file: return nil
        }
    }
}
