import AVKit
import OpenCompanyKit
import SwiftUI

struct CallStage: View {
    let calls: any CallService
    @State private var panel: CallPanel.Tab?
    @State private var corner = Alignment.bottomTrailing
    @State private var drag = CGSize.zero

    var body: some View {
        VStack(spacing: 0) {
            CallHeader(calls: calls, panel: $panel)
            CallNotices(calls: calls)
            stage
                .background { calls.pictureInPictureSource() }
                .overlay(alignment: .bottom) {
                    if calls.captionsOn { CaptionsView(captions: calls.captions) }
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)
            CallControls(calls: calls, panel: $panel)
                .padding(.top, 14)
                .padding(.bottom, 8)
        }
        .background(Color.callStage.ignoresSafeArea())
        .preferredColorScheme(.dark)
        .sheet(item: $panel) { tab in
            CallPanel(calls: calls, tab: tab)
                .presentationDetents([.medium, .large])
                .preferredColorScheme(.dark)
        }
    }

    private var stage: some View {
        let remotes = calls.tiles.filter { !$0.isLocal }
        let local = calls.tiles.first(where: \.isLocal)
        let presenter = calls.tiles.first { $0.screen != nil }
        return ZStack {
            if let presenter, let screen = presenter.screen {
                VStack(spacing: 8) {
                    ZStack(alignment: .bottomLeading) {
                        Color.callTile
                        calls.video(screen, fit: true)
                        TileName(tile: presenter, suffix: String(localized: "is presenting"))
                            .padding(10)
                    }
                    .clipShape(.rect(cornerRadius: 20, style: .continuous))
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            ForEach(remotes) { tile in
                                CallTileView(calls: calls, tile: tile, compact: true)
                                    .frame(width: 104, height: 132)
                            }
                        }
                    }
                    .scrollIndicators(.hidden)
                    .frame(height: remotes.isEmpty ? 0 : 132)
                }
            } else if remotes.isEmpty {
                Waiting(calls: calls)
            } else {
                TileGrid(calls: calls, tiles: remotes)
            }
        }
        .overlay(alignment: corner) {
            if let local, local.camera != nil {
                CallTileView(calls: calls, tile: local, compact: true)
                    .frame(width: 104, height: 140)
                    .shadow(color: .black.opacity(0.4), radius: 12, y: 6)
                    .padding(12)
                    .offset(drag)
                    .gesture(
                        DragGesture()
                            .onChanged { drag = $0.translation }
                            .onEnded { value in
                                let horizontal = value.predictedEndTranslation.width
                                let vertical = value.predictedEndTranslation.height
                                let leading = corner.horizontal == .leading ? horizontal < 120 : horizontal < -120
                                let top = corner.vertical == .top ? vertical < 160 : vertical < -160
                                withAnimation(.snappy) {
                                    corner = Alignment(horizontal: leading ? .leading : .trailing, vertical: top ? .top : .bottom)
                                    drag = .zero
                                }
                            }
                    )
                    .accessibilityLabel("Your camera")
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .animation(.snappy, value: local?.camera?.id)
    }
}

extension Color {
    static let callStage = Color(red: 0.055, green: 0.06, blue: 0.07)
    static let callTile = Color(red: 0.12, green: 0.125, blue: 0.14)
}

private struct CallHeader: View {
    let calls: any CallService
    @Binding var panel: CallPanel.Tab?

    var body: some View {
        HStack(spacing: 12) {
            Button("Minimize", systemImage: "chevron.down") { calls.isExpanded = false }
                .labelStyle(.iconOnly)
                .font(.body.weight(.semibold))
                .frame(width: 44, height: 44)
                .glassEffect(.regular.interactive(), in: .circle)
            VStack(alignment: .leading, spacing: 1) {
                Text(calls.title)
                    .font(.headline)
                    .lineLimit(1)
                CallStatus(calls: calls)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            Button {
                panel = .people
            } label: {
                Label("\(max(1, calls.tiles.count))", systemImage: "person.2.fill")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 14)
                    .frame(height: 44)
            }
            .glassEffect(.regular.interactive(), in: .capsule)
            .accessibilityLabel("People in the call")
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16)
        .padding(.top, 4)
    }
}

struct CallStatus: View {
    let calls: any CallService

    var body: some View {
        switch calls.phase {
        case .connecting: Text("Connecting…")
        case .calling: Text("Calling…")
        case .reconnecting: Text("Reconnecting…")
        case .live:
            if let call = calls.call {
                Text(call.startedAt, style: .timer).monospacedDigit()
            } else {
                Text("Call in progress")
            }
        }
    }
}

private struct CallNotices: View {
    let calls: any CallService

    var body: some View {
        let call = calls.call
        let seats = Dictionary(uniqueKeysWithValues: (call?.bots ?? []).map { ($0.botId, $0) })
        let listening = (call?.participants ?? []).contains { $0.bot && $0.present && seats[$0.userId]?.listening != false }
        let transcribing = call?.transcribing == true
        VStack(spacing: 8) {
            if listening || transcribing {
                HStack(spacing: 6) {
                    if listening { NoticeChip(text: String(localized: "Bots can hear the call"), symbol: "ear") }
                    if transcribing { NoticeChip(text: String(localized: "Transcribing"), symbol: "doc.text") }
                    Spacer()
                }
            }
            ForEach(calls.requests) { request in
                HStack(spacing: 10) {
                    Image(systemName: "hand.raised.fill")
                        .foregroundStyle(.yellow)
                    Text("\(request.name) wants to join")
                        .font(.subheadline.weight(.medium))
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Button("Deny") { Task { await calls.decide(request, admit: false) } }
                        .buttonStyle(.bordered)
                    Button("Admit") { Task { await calls.decide(request, admit: true) } }
                        .buttonStyle(.borderedProminent)
                        .tint(Color.ocSuccess)
                }
                .controlSize(.small)
                .padding(10)
                .background(.white.opacity(0.08), in: .rect(cornerRadius: 14, style: .continuous))
            }
            if let notice = calls.notice {
                HStack(spacing: 8) {
                    Image(systemName: "info.circle")
                    Text(notice)
                    Spacer()
                }
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.85))
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(.white.opacity(0.08), in: .rect(cornerRadius: 12, style: .continuous))
                .transition(.opacity)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .animation(.default, value: calls.notice)
        .animation(.default, value: calls.requests)
    }
}

private struct NoticeChip: View {
    let text: String
    let symbol: String

    var body: some View {
        Label(text, systemImage: symbol)
            .font(.caption.weight(.medium))
            .foregroundStyle(.white.opacity(0.85))
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(.white.opacity(0.1), in: .capsule)
    }
}

private struct TileGrid: View {
    let calls: any CallService
    let tiles: [CallTile]

    var body: some View {
        GeometryReader { proxy in
            let columns = tiles.count <= 2 ? 1 : 2
            let rows = (tiles.count + columns - 1) / columns
            let spacing: CGFloat = 8
            let fitted = (proxy.size.height - spacing * CGFloat(rows - 1)) / CGFloat(rows)
            let height = rows <= 3 ? fitted : proxy.size.width / 2 * 1.25
            ScrollView {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: spacing), count: columns), spacing: spacing) {
                    ForEach(tiles) { tile in
                        CallTileView(calls: calls, tile: tile, compact: columns > 1)
                            .frame(height: height)
                    }
                }
            }
            .scrollDisabled(rows <= 3)
            .scrollIndicators(.hidden)
        }
    }
}

struct CallTileView: View {
    let calls: any CallService
    let tile: CallTile
    var compact = false
    @Environment(Directory.self) private var directory

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .bottomLeading) {
                Color.callTile
                if let camera = tile.camera {
                    calls.video(camera, fit: false)
                        .id(camera.id)
                } else {
                    Avatar(member: directory.member(tile.id), userId: tile.id, size: min(proxy.size.width, proxy.size.height) * (compact ? 0.42 : 0.32))
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                if !tile.isLocal || tile.camera == nil {
                    TileName(tile: tile, suffix: nil)
                        .padding(compact ? 6 : 10)
                }
            }
        }
        .clipShape(.rect(cornerRadius: compact ? 16 : 22, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: compact ? 16 : 22, style: .continuous)
                .strokeBorder(Color.ocSuccess, lineWidth: tile.speaking ? 3 : 0)
        }
        .animation(.easeOut(duration: 0.15), value: tile.speaking)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(tile.isLocal ? String(localized: "You") : displayName)
        .accessibilityValue(tile.muted ? String(localized: "Muted") : tile.speaking ? String(localized: "Speaking") : "")
    }

    private var displayName: String {
        tile.name.isEmpty ? directory.member(tile.id)?.name ?? "" : tile.name
    }
}

private struct TileName: View {
    let tile: CallTile
    let suffix: String?
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(spacing: 4) {
            if tile.muted {
                Image(systemName: "mic.slash.fill")
                    .foregroundStyle(.red)
            }
            if tile.isBot {
                Image(systemName: "sparkles")
            }
            Text([tile.isLocal ? String(localized: "You") : name, suffix].compactMap(\.self).joined(separator: " "))
                .lineLimit(1)
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(.white)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(.black.opacity(0.45), in: .capsule)
    }

    private var name: String {
        tile.name.isEmpty ? directory.member(tile.id)?.name ?? "" : tile.name
    }
}

private struct Waiting: View {
    let calls: any CallService
    @Environment(Directory.self) private var directory

    var body: some View {
        VStack(spacing: 18) {
            Spacer()
            ZStack {
                if calls.phase == .calling {
                    Circle()
                        .stroke(Color.ocSuccess.opacity(0.35), lineWidth: 2)
                        .frame(width: 150, height: 150)
                        .phaseAnimator([false, true]) { circle, grown in
                            circle.scaleEffect(grown ? 1.25 : 0.9).opacity(grown ? 0 : 1)
                        } animation: { _ in .easeOut(duration: 1.6) }
                }
                Image(systemName: "headphones")
                    .font(.system(size: 44, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.85))
                    .frame(width: 112, height: 112)
                    .background(Color.callTile, in: .circle)
            }
            VStack(spacing: 4) {
                Text(calls.title)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(.white)
                Group {
                    switch calls.phase {
                    case .calling: Text("Ringing…")
                    case .connecting: Text("Connecting…")
                    case .reconnecting: Text("Reconnecting…")
                    case .live: Text("Waiting for others to join")
                    }
                }
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.6))
            }
            Spacer()
        }
        .frame(maxWidth: .infinity)
    }
}

private struct CaptionsView: View {
    let captions: [CallCaption]

    var body: some View {
        if !captions.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                ForEach(captions) { caption in
                    Text("\(Text("\(caption.speaker):").fontWeight(.semibold).foregroundStyle(.white.opacity(0.7))) \(caption.text)")
                        .font(.subheadline)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(.black.opacity(0.65), in: .rect(cornerRadius: 14, style: .continuous))
            .padding(12)
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Captions")
            .animation(.default, value: captions)
        }
    }
}

private struct CallControls: View {
    let calls: any CallService
    @Binding var panel: CallPanel.Tab?

    var body: some View {
        let call = calls.call
        let botsPresent = (call?.participants ?? []).contains { $0.bot && $0.present }
        GlassEffectContainer(spacing: 12) {
            HStack(spacing: 12) {
                ControlButton(
                    label: calls.microphoneOn ? String(localized: "Mute") : String(localized: "Unmute"),
                    symbol: calls.microphoneOn ? "mic.fill" : "mic.slash.fill",
                    active: !calls.microphoneOn
                ) {
                    calls.setMicrophone(!calls.microphoneOn)
                }
                ControlButton(
                    label: calls.cameraOn ? String(localized: "Turn off camera") : String(localized: "Turn on camera"),
                    symbol: calls.cameraOn ? "video.fill" : "video.slash.fill",
                    active: !calls.cameraOn
                ) {
                    calls.setCamera(!calls.cameraOn)
                }
                RoutePicker()
                    .frame(width: 58, height: 58)
                    .glassEffect(.regular.interactive(), in: .circle)
                    .accessibilityLabel("Audio output")
                Menu {
                    if calls.cameraOn {
                        Button("Switch camera", systemImage: "arrow.triangle.2.circlepath.camera") { calls.flipCamera() }
                    }
                    Button("Chat", systemImage: "bubble.left.and.bubble.right") { panel = .chat }
                    Button("People and bots", systemImage: "person.2") { panel = .people }
                    if botsPresent {
                        Section {
                            Toggle(isOn: Binding { calls.captionsOn } set: { calls.captionsOn = $0 }) {
                                Label("Captions", systemImage: "captions.bubble")
                            }
                            Toggle(isOn: Binding { calls.botsSeeVideo } set: { calls.showBotsVideo($0) }) {
                                Label("Show bots your video", systemImage: "eye")
                            }
                        } footer: {
                            Text("Bots only see your camera and screen while this is on")
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .font(.title3.weight(.semibold))
                        .frame(width: 58, height: 58)
                        .contentShape(.circle)
                }
                .glassEffect(.regular.interactive(), in: .circle)
                .accessibilityLabel("More")
                Button {
                    calls.leave()
                } label: {
                    Image(systemName: "phone.down.fill")
                        .font(.title3.weight(.semibold))
                        .frame(width: 58, height: 58)
                }
                .glassEffect(.regular.tint(.red).interactive(), in: .circle)
                .accessibilityLabel("Leave call")
            }
            .foregroundStyle(.white)
        }
    }
}

private struct ControlButton: View {
    let label: String
    let symbol: String
    let active: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.title3.weight(.semibold))
                .foregroundStyle(active ? Color.black : Color.white)
                .contentTransition(.symbolEffect(.replace))
                .frame(width: 58, height: 58)
        }
        .glassEffect(active ? .regular.tint(.white).interactive() : .regular.interactive(), in: .circle)
        .accessibilityLabel(label)
    }
}

private struct RoutePicker: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let picker = AVRoutePickerView()
        picker.tintColor = .white
        picker.activeTintColor = .systemGreen
        picker.prioritizesVideoDevices = false
        return picker
    }

    func updateUIView(_ picker: AVRoutePickerView, context: Context) {}
}

struct CallBanner: View {
    let calls: any CallService

    var body: some View {
        Group {
            if calls.activeCallId != nil, !calls.isExpanded {
                HStack(spacing: 10) {
                    Image(systemName: "waveform")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Color.ocSuccess)
                        .symbolEffect(.variableColor.iterative, isActive: calls.tiles.contains { !$0.isLocal && $0.speaking })
                    VStack(alignment: .leading, spacing: 0) {
                        Text(calls.title)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color.ocForeground)
                            .lineLimit(1)
                        CallStatus(calls: calls)
                            .font(.caption)
                            .foregroundStyle(Color.ocMutedForeground)
                    }
                    Spacer(minLength: 8)
                    Button(calls.microphoneOn ? "Mute" : "Unmute", systemImage: calls.microphoneOn ? "mic.fill" : "mic.slash.fill") {
                        calls.setMicrophone(!calls.microphoneOn)
                    }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.circle)
                    .tint(calls.microphoneOn ? nil : Color.ocDestructive)
                    Button("Leave call", systemImage: "phone.down.fill") { calls.leave() }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderedProminent)
                        .buttonBorderShape(.circle)
                        .tint(Color.ocDestructive)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(Color.ocSuccess.opacity(0.12))
                .background(Color.ocBackground)
                .contentShape(.rect)
                .onTapGesture { calls.isExpanded = true }
                .accessibilityAction(named: "Open call") { calls.isExpanded = true }
                .transition(.move(edge: .top).combined(with: .opacity))
            } else if calls.activeCallId == nil, let notice = calls.notice {
                HStack(spacing: 8) {
                    Image(systemName: "phone.down")
                        .foregroundStyle(Color.ocMutedForeground)
                    Text(notice)
                        .font(.subheadline)
                        .foregroundStyle(Color.ocForeground)
                    Spacer(minLength: 8)
                    Button("Dismiss", systemImage: "xmark") { calls.notice = nil }
                        .labelStyle(.iconOnly)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.ocMutedForeground)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(Color.ocMuted)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.snappy, value: calls.activeCallId)
        .animation(.snappy, value: calls.isExpanded)
        .animation(.snappy, value: calls.notice)
    }
}
