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
            if !message.body.isEmpty {
                MarkdownView(source: directory.markdown(message.body), compact: true)
                    .overlay(alignment: .bottomTrailing) {
                        if message.streaming { ProgressView().controlSize(.mini).offset(x: 18) }
                    }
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
        }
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
            MarkdownView(source: directory.markdown(draft.body), compact: true)
                .opacity(draft.failed ? 1 : 0.55)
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

struct AttachmentList: View {
    var attachments: [Attachment]
    @Environment(\.imageLoader) private var loader
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(attachments) { attachment in
                let path = "files/\(attachment.id)/\(attachment.name)"
                if attachment.isImage, let width = attachment.width, let height = attachment.height {
                    let ratio = CGFloat(width) / CGFloat(max(1, height))
                    RemoteImage(url: loader?.url(path), maxPixel: 720) {
                        Rectangle().fill(Color.ocMuted)
                    }
                    .aspectRatio(ratio, contentMode: .fit)
                    .frame(maxWidth: min(280, 280 * ratio), maxHeight: 280)
                    .clipShape(.rect(cornerRadius: 12, style: .continuous))
                    .accessibilityLabel(attachment.name)
                } else {
                    HStack(spacing: 10) {
                        Image(systemName: "doc")
                            .font(.title3)
                            .foregroundStyle(Color.ocMutedForeground)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(attachment.name).font(.subheadline.weight(.medium)).lineLimit(1)
                            Text(Int64(attachment.size), format: .byteCount(style: .file))
                                .font(.caption)
                                .foregroundStyle(Color.ocMutedForeground)
                        }
                    }
                    .padding(10)
                    .frame(maxWidth: 280, alignment: .leading)
                    .background(Color.ocMuted, in: .rect(cornerRadius: 12, style: .continuous))
                }
            }
        }
    }
}
