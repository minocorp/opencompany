import AVKit
import LiveKit
import OpenCompanyUI
import SwiftUI
import UIKit

@MainActor
final class PictureInPicture {
    private unowned let manager: CallManager
    private var controller: AVPictureInPictureController?
    private weak var source: UIView?

    init(manager: CallManager) {
        self.manager = manager
    }

    func attach(_ view: UIView) {
        guard AVPictureInPictureController.isPictureInPictureSupported(), source !== view else { return }
        source = view
        let content = AVPictureInPictureVideoCallViewController()
        content.preferredContentSize = CGSize(width: 720, height: 960)
        let host = UIHostingController(rootView: PictureInPictureContent(manager: manager))
        host.view.backgroundColor = .black
        host.view.translatesAutoresizingMaskIntoConstraints = false
        content.addChild(host)
        content.view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.leadingAnchor.constraint(equalTo: content.view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: content.view.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: content.view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: content.view.bottomAnchor),
        ])
        host.didMove(toParent: content)
        let controller = AVPictureInPictureController(contentSource: .init(activeVideoCallSourceView: view, contentViewController: content))
        controller.canStartPictureInPictureAutomaticallyFromInline = manager.activeCallId != nil
        self.controller = controller
    }

    func update() {
        controller?.canStartPictureInPictureAutomaticallyFromInline = manager.activeCallId != nil
    }

    func stop() {
        controller?.stopPictureInPicture()
        controller?.canStartPictureInPictureAutomaticallyFromInline = false
    }
}

struct PictureInPictureSource: UIViewRepresentable {
    let pictureInPicture: PictureInPicture

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = .clear
        pictureInPicture.attach(view)
        return view
    }

    func updateUIView(_ view: UIView, context: Context) {}
}

private struct PictureInPictureContent: View {
    let manager: CallManager

    var body: some View {
        let others = manager.tiles.filter { !$0.isLocal }
        let focus = others.first { $0.screen != nil }
            ?? others.first { $0.speaking && $0.camera != nil }
            ?? others.first { $0.camera != nil }
            ?? others.first { $0.speaking }
            ?? others.first
        ZStack {
            Color.black
            if let focus, let video = focus.screen ?? focus.camera, let track = video.track as? VideoTrack {
                SwiftUIVideoView(track, layoutMode: focus.screen == nil ? .fill : .fit, renderMode: .sampleBuffer)
                    .id(video.id)
            } else {
                VStack(spacing: 10) {
                    Image(systemName: "waveform")
                        .font(.system(size: 34, weight: .semibold))
                        .symbolEffect(.variableColor.iterative, isActive: focus?.speaking == true)
                        .foregroundStyle(.green)
                    Text(focus?.name ?? manager.title)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                }
                .padding()
            }
        }
        .ignoresSafeArea()
    }
}
