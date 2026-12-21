import OpenCompanyKit
import SwiftUI

struct TimelineEntry: Identifiable, Hashable {
    enum Content: Hashable {
        case message(Message)
        case draft(Draft)
    }

    var content: Content
    var continuation: Bool
    var day: Date?

    var id: String {
        switch content {
        case .message(let message): message.id
        case .draft(let draft): draft.id
        }
    }

    var authorId: String? {
        switch content {
        case .message(let message): message.webhook == nil ? message.authorId : "webhook:\(message.webhook!.id)"
        case .draft: nil
        }
    }

    var createdAt: Date {
        switch content {
        case .message(let message): message.createdAt
        case .draft(let draft): draft.createdAt
        }
    }

    static func build(messages: [Message], drafts: [Draft], me: String, threadRoot: String? = nil) -> [TimelineEntry] {
        let items: [(Content, Date, String?)] = messages
            .filter { !$0.isDeleted || $0.replyCount > 0 }
            .map { (.message($0), $0.createdAt, $0.webhook.map { "webhook:\($0.id)" } ?? $0.authorId) }
            + drafts.map { (.draft($0), $0.createdAt, me) }
        let sorted = items.sorted { $0.1 < $1.1 }
        var entries: [TimelineEntry] = []
        var previous: (Date, String?)?
        let calendar = Calendar.current
        for (content, date, author) in sorted {
            var day: Date?
            var continuation = false
            if let (lastDate, lastAuthor) = previous {
                if !calendar.isDate(lastDate, inSameDayAs: date) {
                    day = calendar.startOfDay(for: date)
                } else if lastAuthor == author, author != nil, date.timeIntervalSince(lastDate) < 300 {
                    continuation = true
                }
            } else if threadRoot == nil {
                day = calendar.startOfDay(for: date)
            }
            if case .message(let message) = content, message.id == threadRoot { continuation = false }
            entries.append(TimelineEntry(content: content, continuation: continuation, day: day))
            previous = (date, author)
        }
        return entries
    }
}

struct TimelineData: Equatable, Sendable {
    var messages: [Message] = []
    var drafts: [Draft] = []
    var ephemerals: [Ephemeral] = []
}

struct EphemeralRow: View {
    var ephemeral: Ephemeral
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory

    var body: some View {
        MessageLayout(continuation: false) {
            Avatar(member: directory.member(ephemeral.authorId), userId: ephemeral.authorId, size: 36)
        } header: {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(directory.name(ephemeral.authorId)).font(.subheadline.weight(.semibold))
                Text(Format.time(ephemeral.createdAt)).font(.caption).foregroundStyle(Color.ocMutedForeground).monospacedDigit()
            }
        } content: {
            if let ui = ephemeral.ui, ui.isRenderable {
                BotUIView(ui: ui, botId: ephemeral.authorId, source: .message(ephemeral.id)).id(ui)
            } else {
                MarkdownView(source: directory.markdown(ephemeral.body), compact: true)
            }
            HStack(spacing: 6) {
                Image(systemName: "eye")
                Text(ephemeral.toolUse.map { String(localized: "Only visible to you · /\($0.tool)") } ?? String(localized: "Only visible to you"))
                    .lineLimit(1)
                Spacer(minLength: 8)
                Button("Dismiss") { Task { await session.dismiss(ephemeral) } }
                    .font(.footnote.weight(.semibold))
                    .buttonStyle(.borderless)
            }
            .font(.footnote)
            .foregroundStyle(Color.ocMutedForeground)
            .padding(.top, 2)
        }
        .padding(.vertical, 4)
        .background(Color.ocMuted.opacity(0.45))
    }
}

struct DaySeparator: View {
    var day: Date

    var body: some View {
        HStack(spacing: 10) {
            Rectangle().fill(Color.ocBorder).frame(height: 1)
            Text(Format.day(day))
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Color.ocMutedForeground)
                .fixedSize()
            Rectangle().fill(Color.ocBorder).frame(height: 1)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .accessibilityAddTraits(.isHeader)
    }
}

struct TypingRow: View {
    var channelId: String
    var threadId: String?
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory

    var body: some View {
        let typists = session.typing(in: channelId, thread: threadId)
        HStack(spacing: 8) {
            if !typists.isEmpty {
                TypingDots()
                Text(summary(typists))
                    .font(.footnote)
                    .foregroundStyle(Color.ocMutedForeground)
                    .lineLimit(1)
            }
        }
        .frame(height: 22)
        .padding(.horizontal, 16)
        .padding(.top, 4)
        .animation(.default, value: typists)
    }

    private func summary(_ typists: [WorkspaceSession.TypingEntry]) -> String {
        if typists.count == 1, let typist = typists.first {
            let name = directory.name(typist.userId)
            if let status = typist.status { return "\(name): \(status)" }
            return directory.member(typist.userId)?.kind == .bot ? String(localized: "\(name) is working") : String(localized: "\(name) is typing")
        }
        if typists.count == 2 {
            return String(localized: "\(directory.name(typists[0].userId)) and \(directory.name(typists[1].userId)) are typing")
        }
        return String(localized: "Several people are typing")
    }
}

private struct TypingDots: View {
    var body: some View {
        TimelineView(.animation) { context in
            let phase = context.date.timeIntervalSinceReferenceDate * 3
            HStack(spacing: 3) {
                ForEach(0..<3, id: \.self) { index in
                    Circle()
                        .fill(Color.ocMutedForeground)
                        .frame(width: 5, height: 5)
                        .opacity(0.35 + 0.65 * max(0, sin(phase - Double(index) * 0.8)))
                }
            }
        }
        .accessibilityHidden(true)
    }
}
