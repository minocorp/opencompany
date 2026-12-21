import OpenCompanyKit
import SwiftUI
import UIKit

struct MessageActions {
    var reply: ((Message) -> Void)?
    var edit: (Message) -> Void
    var react: (String, Message) -> Void
    var delete: (Message) -> Void
    var openThread: ((Message) -> Void)?
    var retry: (Draft) -> Void
    var discard: (Draft) -> Void
    var tools: [AvailableTool] = []
}

struct EntryView: View {
    var entry: TimelineEntry
    var actions: MessageActions
    var threadRoot = false

    var body: some View {
        VStack(spacing: 0) {
            if let day = entry.day { DaySeparator(day: day) }
            switch entry.content {
            case .message(let message):
                MessageRow(message: message, continuation: entry.continuation, actions: actions, threadRoot: threadRoot)
            case .draft(let draft):
                DraftRow(draft: draft, continuation: entry.continuation, actions: actions)
            }
        }
    }
}

struct MessageRow: View {
    var message: Message
    var continuation: Bool
    var actions: MessageActions
    var threadRoot = false
    @Environment(Directory.self) private var directory
    @Environment(WorkspaceSession.self) private var session
    @State private var confirmDelete = false
    @State private var run = BotToolRun()

    private static let quickReactions = ["👍", "❤️", "😂", "🎉", "👀", "🙏"]

    var body: some View {
        MessageLayout(continuation: continuation) {
            avatar
        } header: {
            header
        } content: {
            content
        }
        .contentShape(.rect)
        .contextMenu {
            if !message.isDeleted {
                ControlGroup {
                    ForEach(Self.quickReactions, id: \.self) { emoji in
                        Button(emoji) { actions.react(emoji, message) }
                    }
                }
                .controlGroupStyle(.palette)
                if let reply = actions.reply {
                    Button("Reply in thread", systemImage: "arrowshape.turn.up.left") { reply(message) }
                }
                Button("Copy text", systemImage: "doc.on.doc") { UIPasteboard.general.string = directory.plain(message.body) }
                if message.authorId == session.meId, message.webhook == nil {
                    Button("Edit", systemImage: "pencil") { actions.edit(message) }
                    Button("Delete", systemImage: "trash", role: .destructive) { confirmDelete = true }
                }
                BotToolsSection(tools: actions.tools) { tool in
                    Task {
                        await run.run(
                            tool,
                            surface: .messageAction,
                            context: ToolContext(channelId: message.channelId, threadId: message.threadId, messageId: message.id),
                            session: session
                        )
                    }
                }
            }
        }
        .confirmationDialog("Delete this message?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { actions.delete(message) }
        } message: {
            Text("It’s removed for everyone.")
        }
        .accessibilityElement(children: .combine)
        .accessibilityAction(named: "Reply in thread") { actions.reply?(message) }
    }

    @ViewBuilder
    private var avatar: some View {
        if let webhook = message.webhook {
            Avatar(seed: webhook.id, path: nil, shape: .square, size: 36)
        } else {
            Avatar(member: directory.member(message.authorId), userId: message.authorId ?? message.id, size: 36)
        }
    }

    private var author: Member? { directory.member(message.authorId) }

    private var header: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(message.webhook?.name ?? directory.name(message.authorId))
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.ocForeground)
            if message.webhook != nil || author?.kind == .bot {
                Text("BOT")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(Color.ocMutedForeground)
                    .padding(.horizontal, 4)
                    .padding(.vertical, 1)
                    .background(Color.ocMuted, in: .rect(cornerRadius: 4))
            }
            Text(Format.time(message.createdAt))
                .font(.caption)
                .foregroundStyle(Color.ocMutedForeground)
                .monospacedDigit()
        }
    }

    @ViewBuilder
    private var content: some View {
        if message.isDeleted {
            Text("This message was deleted.")
                .italic()
                .foregroundStyle(Color.ocMutedForeground)
        } else {
            if let toolUse = message.toolUse {
                Text("\(directory.name(toolUse.userId)) used /\(toolUse.tool)")
                    .font(.caption)
                    .foregroundStyle(Color.ocMutedForeground)
                    .lineLimit(1)
            }
            if let call = message.call {
                CallCard(call: call, message: message)
            } else if let ui = message.ui, ui.isRenderable, let botId = message.authorId {
                BotUIView(ui: ui, botId: botId, source: .message(message.id)).id(ui)
            } else if !message.body.isEmpty {
                MarkdownView(source: directory.markdown(message.body), compact: true)
            }
            if let app = message.app, let botId = message.authorId {
                AppFrameView(
                    botId: botId,
                    resourceUri: app.resourceUri,
                    source: .message(message.id),
                    toolInput: app.toolInput,
                    toolResult: app.toolResult
                )
            }
            if message.streaming {
                StreamingDot()
            } else if message.interrupted {
                Text("Stopped before finishing").font(.caption).foregroundStyle(Color.ocMutedForeground)
            }
            if message.editedAt != nil {
                Text("(edited)").font(.caption).foregroundStyle(Color.ocMutedForeground)
            }
            if !message.attachments.isEmpty {
                AttachmentList(attachments: message.attachments)
            }
            if !message.reactions.isEmpty {
                ReactionRow(message: message, react: actions.react)
            }
            if message.replyCount > 0, !threadRoot, let open = actions.openThread {
                ThreadSummary(message: message) { open(message) }
            }
            BotToolStatus(run: run)
        }
    }
}

struct StreamingDot: View {
    var body: some View {
        Circle()
            .fill(Color.ocMutedForeground)
            .frame(width: 8, height: 8)
            .phaseAnimator([1.0, 0.25]) { dot, opacity in
                dot.opacity(opacity)
            } animation: { _ in
                .easeInOut(duration: 0.6)
            }
            .padding(.vertical, 4)
            .accessibilityLabel("Writing")
    }
}

struct MessageLayout<Avatar: View, Header: View, Content: View>: View {
    var continuation: Bool
    @ViewBuilder var avatar: Avatar
    @ViewBuilder var header: Header
    @ViewBuilder var content: Content

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            if continuation {
                Color.clear.frame(width: 36, height: 1)
            } else {
                avatar
            }
            VStack(alignment: .leading, spacing: 4) {
                if !continuation { header }
                content
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 16)
        .padding(.top, continuation ? 2 : 10)
        .padding(.bottom, 2)
    }
}

struct DraftRow: View {
    var draft: Draft
    var continuation: Bool
    var actions: MessageActions
    @Environment(Directory.self) private var directory
    @Environment(AccountSession.self) private var account

    var body: some View {
        MessageLayout(continuation: continuation) {
            Avatar(seed: account.account.userId, path: account.me.value?.avatarId.map { "avatars/\(account.account.userId)/\($0)" }, size: 36)
        } header: {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(account.me.value?.name ?? account.account.name).font(.subheadline.weight(.semibold))
                Text(Format.time(draft.createdAt)).font(.caption).foregroundStyle(Color.ocMutedForeground)
            }
        } content: {
            if !draft.body.isEmpty {
                MarkdownView(source: directory.markdown(draft.body), compact: true)
                    .opacity(draft.failed ? 1 : 0.55)
            }
            if !draft.attachments.isEmpty {
                DraftAttachments(attachments: draft.attachments)
            }
            if draft.failed {
                Menu {
                    Button("Try again", systemImage: "arrow.clockwise") { actions.retry(draft) }
                    Button("Delete", systemImage: "trash", role: .destructive) { actions.discard(draft) }
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "exclamationmark.circle.fill")
                        Text("Not sent")
                        Text("· Tap to retry").foregroundStyle(Color.ocMutedForeground)
                    }
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color.ocDestructive)
                }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(draft.failed ? "Not sent" : "Sending")
    }
}

struct ReactionRow: View {
    var message: Message
    var react: (String, Message) -> Void
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory

    var body: some View {
        FlowLayout(spacing: 6) {
            ForEach(message.reactions, id: \.emoji) { reaction in
                let mine = reaction.userIds.contains(session.meId)
                Button {
                    react(reaction.emoji, message)
                } label: {
                    HStack(spacing: 4) {
                        Text(reaction.emoji)
                        Text(reaction.userIds.count, format: .number)
                            .font(.footnote.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(mine ? Color.ocInfo : Color.ocMutedForeground)
                    }
                    .padding(.horizontal, 9)
                    .frame(height: 30)
                    .background(mine ? Color.ocInfo.opacity(0.14) : Color.ocMuted, in: .capsule)
                    .overlay { if mine { Capsule().strokeBorder(Color.ocInfo.opacity(0.5), lineWidth: 1) } }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(reaction.emoji) \(reaction.userIds.count)")
                .accessibilityHint(reaction.userIds.map { directory.name($0) }.formatted(.list(type: .and)))
            }
        }
        .padding(.top, 2)
    }
}

struct ThreadSummary: View {
    var message: Message
    var open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(spacing: 8) {
                AvatarStack(userIds: message.replierIds, size: 20)
                Text(message.replyCount == 1 ? "1 reply" : "\(message.replyCount) replies")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Color.ocInfo)
                if let last = message.lastReplyAt {
                    Text(Format.relative(last))
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                }
            }
            .padding(.vertical, 4)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}
