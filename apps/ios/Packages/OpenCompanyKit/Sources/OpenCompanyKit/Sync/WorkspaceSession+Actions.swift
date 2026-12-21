import Foundation
import GRDB

extension WorkspaceSession {
    public func send(
        _ text: String,
        in channelId: String,
        thread threadId: String? = nil,
        alsoInChannel: Bool = false,
        attachments: [DraftAttachment] = []
    ) {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty || !attachments.isEmpty else { return }
        let draft = Draft(channelId: channelId, threadId: threadId, alsoInChannel: alsoInChannel, body: body, attachments: attachments)
        let scope = id
        lastTypingSent[Self.place(channelId, threadId)] = nil
        Task {
            await enqueue { db in try db.save(draft, in: scope) }.value
            await deliver(draft)
        }
    }

    public func retry(_ draft: Draft) {
        var draft = draft
        draft.failed = false
        let scope = id
        let pending = draft
        for attachment in draft.attachments where attachment.fileId == nil {
            if let job = UploadStore.job(attachment.id), job.failure != nil {
                Uploads.app.retry(job.id)
            }
        }
        Task {
            await enqueue { db in try db.save(pending, in: scope) }.value
            await deliver(pending)
        }
    }

    public func discard(_ draft: Draft) {
        let scope = id
        enqueue { db in try db.remove(Draft.self, keys: [draft.id], in: scope) }
        let ids = draft.attachments.map(\.id)
        if !ids.isEmpty { Task { await Uploads.app.cancel(ids) } }
    }

    func adopt(_ shared: [SharedDraft]) async {
        let scope = id
        let drafts = shared.filter { $0.workspaceId == scope }.map(\.draft)
        guard !drafts.isEmpty else { return }
        await enqueue { db in try db.save(drafts, in: scope) }.value
    }

    public func uploadFinished(_ job: UploadJob) {
        guard job.workspaceId == id else { return }
        let scope = id
        Task {
            guard let drafts = try? await store.read({ db in try db.fetch(Draft.self, in: scope) }) else { return }
            for draft in drafts where draft.attachments.contains(where: { $0.id == job.id }) {
                if job.failure != nil {
                    await enqueue { db in try db.update(Draft.self, key: draft.id, in: scope) { $0.failed = true } }.value
                } else if !draft.failed {
                    await deliver(draft)
                }
            }
        }
    }

    func flushOutbox() {
        let scope = id
        Task {
            guard let drafts = try? await store.read({ db in try db.fetch(Draft.self, in: scope) }) else { return }
            for draft in drafts where !draft.failed {
                await deliver(draft)
            }
        }
    }

    func deliver(_ draft: Draft, renewing: Bool = true) async {
        var draft = draft
        draft.attachments = draft.attachments.map { attachment in
            var attachment = attachment
            if attachment.fileId == nil { attachment.fileId = UploadStore.job(attachment.id)?.fileId }
            return attachment
        }
        let scope = id
        guard draft.isReady else {
            let failed = draft.attachments.contains { UploadStore.job($0.id).map { $0.failure != nil && $0.failure != .unreachable } ?? true }
            if failed {
                let draftId = draft.id
                await enqueue { db in try db.update(Draft.self, key: draftId, in: scope) { $0.failed = true } }.value
            }
            return
        }
        guard delivering.insert(draft.id).inserted else { return }
        defer { delivering.remove(draft.id) }
        do {
            let message = try await client.send(API.send(draft))
            let sent = draft
            await enqueue { db in
                try db.save(message, in: scope)
                try db.remove(Draft.self, keys: [sent.id], in: scope)
            }.value
            UploadStore.remove(draft.attachments.map(\.id))
            await refreshChannel(draft.channelId)
        } catch let error as APIError where renewing && error.status == 400 && error.message.contains("current time") {
            let renewed = draft.renewed()
            let stale = draft.id
            await enqueue { db in
                try db.remove(Draft.self, keys: [stale], in: scope)
                try db.save(renewed, in: scope)
            }.value
            delivering.remove(draft.id)
            await deliver(renewed, renewing: false)
        } catch where error.isOffline || error.isCancellation {
        } catch {
            let draftId = draft.id
            await enqueue { db in
                try db.update(Draft.self, key: draftId, in: scope) { $0.failed = true }
            }.value
        }
    }

    public func edit(_ message: Message, body: String) async throws {
        let scope = id
        let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text != message.body else { return }
        await enqueue { db in
            try db.update(Message.self, key: message.id, in: scope) {
                $0.body = text
                $0.editedAt = .now
            }
        }.value
        do {
            let saved = try await client.send(API.edit(message.id, body: text))
            await enqueue { db in try db.save(saved, in: scope) }.value
        } catch {
            await enqueue { db in try db.save(message, in: scope) }.value
            throw error
        }
    }

    public func delete(_ message: Message) async throws {
        let scope = id
        await enqueue { db in try db.remove(Message.self, keys: [message.id], in: scope) }.value
        do {
            try await client.send(API.delete(message.id))
            if let threadId = message.threadId { _ = try? await loadMessage(threadId) }
        } catch {
            await enqueue { db in try db.save(message, in: scope) }.value
            throw error
        }
    }

    public func toggleReaction(_ emoji: String, on message: Message) async {
        let scope = id
        let me = meId
        let adding = !(message.reactions.first { $0.emoji == emoji }?.userIds.contains(me) ?? false)
        await enqueue { db in
            try db.update(Message.self, key: message.id, in: scope) { message in
                message.reactions = message.reactions.toggling(emoji, by: me, on: adding)
            }
        }.value
        do {
            let saved = try await client.send(adding ? API.react(message.id, with: emoji) : API.unreact(message.id, with: emoji))
            await enqueue { db in try db.save(saved, in: scope) }.value
        } catch {
            _ = try? await loadMessage(message.id)
        }
    }

    public func markRead(_ channel: Channel) {
        guard channel.unreadCount > 0 || channel.mentionCount > 0 || channel.lastReadMessageId != channel.lastMessageId else { return }
        let scope = id
        let through = channel.lastMessageId
        enqueue { db in
            try db.update(Channel.self, key: channel.id, in: scope) { channel in
                channel.unreadCount = 0
                channel.mentionCount = 0
                channel.lastReadMessageId = through
            }
        }
        pendingReads[channel.id]?.cancel()
        pendingReads[channel.id] = Task {
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled else { return }
            pendingReads[channel.id] = nil
            _ = try? await client.send(API.markRead(channel.id, through: through))
        }
    }

    public func noteTyping(in channelId: String, thread threadId: String?) {
        let place = Self.place(channelId, threadId)
        if let last = lastTypingSent[place], Date.now.timeIntervalSince(last) < 3 { return }
        lastTypingSent[place] = .now
        Task { _ = try? await client.send(API.typing(channelId, threadId: threadId)) }
    }

    public func update(_ issue: Issue, _ change: IssueChange) async throws {
        guard !change.isEmpty else { return }
        let scope = id
        await enqueue { db in try db.save(change.applied(to: issue), in: scope) }.value
        do {
            let saved = try await client.send(API.update(issue.id, change))
            await enqueue { db in try db.save(saved, in: scope) }.value
            await refreshIssue(issue.id)
        } catch {
            await refreshIssue(issue.id)
            throw error
        }
    }

    public func createIssue(in teamId: String, _ change: IssueChange) async throws -> Issue {
        let scope = id
        let issue = try await client.send(API.createIssue(in: teamId, change))
        await enqueue { db in try db.save(issue, in: scope) }.value
        return issue
    }

    public func markDone(_ items: [InboxItem]) async {
        let scope = id
        let ids = items.filter(\.isUnread).map(\.id)
        guard !ids.isEmpty else { return }
        let now = Date.now
        await enqueue { db in
            for id in ids {
                try db.update(InboxItem.self, key: id, in: scope) { $0.readAt = now }
            }
        }.value
        unreadInbox = max(0, unreadInbox - ids.count)
        do {
            try await client.send(API.markInboxRead(scope, ids: ids))
        } catch {
            schedule(.inbox)
        }
    }

    public func markAllDone() async {
        let scope = id
        let now = Date.now
        await enqueue { db in
            for item in try db.fetch(InboxItem.self, in: scope) where item.isUnread {
                var read = item
                read.readAt = now
                try db.save(read, in: scope)
            }
        }.value
        unreadInbox = 0
        do {
            try await client.send(API.markInboxRead(scope))
        } catch {
            schedule(.inbox)
        }
    }

    public func openDirect(with userIds: [String]) async throws -> Channel {
        let scope = id
        let channel = try await client.send(API.openDirect(scope, with: userIds))
        await enqueue { db in try db.save(channel, in: scope) }.value
        return channel
    }

    public func join(_ channel: Channel) async throws {
        try await client.send(API.join(channel.id))
        await refreshChannel(channel.id)
    }

    public func toggleFavorite(_ target: FavoriteTarget, existing: Favorite?) async throws {
        let scope = id
        if let existing {
            await enqueue { db in try db.remove(Favorite.self, keys: [existing.id], in: scope) }.value
            do {
                try await client.send(API.unfavorite(existing.id))
            } catch {
                schedule(.favorites)
                throw error
            }
        } else {
            let favorite = try await client.send(API.favorite(target))
            await enqueue { db in try db.save(favorite, in: scope) }.value
            schedule(.favorites)
        }
    }
}

extension [Reaction] {
    func toggling(_ emoji: String, by userId: String, on adding: Bool) -> [Reaction] {
        var reactions = self
        if let index = reactions.firstIndex(where: { $0.emoji == emoji }) {
            var users = reactions[index].userIds.filter { $0 != userId }
            if adding { users.append(userId) }
            if users.isEmpty { reactions.remove(at: index) } else { reactions[index].userIds = users }
        } else if adding {
            reactions.append(Reaction(emoji: emoji, userIds: [userId]))
        }
        return reactions
    }
}

extension IssueChange {
    func applied(to issue: Issue) -> Issue {
        var issue = issue
        for (key, value) in fields {
            switch key {
            case "title": issue.title = value.string ?? issue.title
            case "description": issue.description = value.string ?? issue.description
            case "statusId": issue.statusId = value.string ?? issue.statusId
            case "priority": issue.priority = value.number.map { Int($0) } ?? issue.priority
            case "assigneeId": issue.assigneeId = value.string
            case "labelIds": issue.labelIds = value.strings ?? issue.labelIds
            case "projectId": issue.projectId = value.string
            case "dueDate": issue.dueDate = value.string
            case "cycleId": issue.cycleId = value.string
            default: break
            }
        }
        issue.updatedAt = .now
        return issue
    }
}
