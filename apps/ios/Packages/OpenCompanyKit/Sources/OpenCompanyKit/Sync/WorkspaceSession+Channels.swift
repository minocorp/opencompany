import Foundation

extension WorkspaceSession {
    public func createChannel(_ channel: NewChannel, adding userIds: [String]) async throws -> Channel {
        let scope = id
        let created = try await client.send(API.createChannel(scope, channel))
        for userId in userIds where userId != meId {
            _ = try? await client.send(API.addMember(userId, to: created.id))
        }
        let fresh = (try? await client.send(API.channel(created.id))) ?? created
        await enqueue { db in try db.save(fresh, in: scope) }.value
        return fresh
    }

    public func members(of channelId: String) async throws -> [ChannelMember] {
        try await client.send(API.channelMembers(channelId))
    }

    public func add(_ userIds: [String], to channelId: String) async throws {
        for userId in userIds {
            try await client.send(API.addMember(userId, to: channelId))
        }
        await refreshChannel(channelId)
    }

    public func leave(_ channel: Channel) async throws {
        try await client.send(API.leave(channel.id))
        await refreshChannel(channel.id)
        schedule(.channels)
    }

    public func rename(_ channel: Channel, to name: String) async throws {
        try await save(API.updateChannel(channel.id, name: name))
    }

    public func setTopic(_ channel: Channel, to topic: String) async throws {
        try await save(API.updateChannel(channel.id, topic: topic))
    }

    public func setMuted(_ channel: Channel, _ muted: Bool) async throws {
        let scope = id
        await enqueue { db in try db.update(Channel.self, key: channel.id, in: scope) { $0.muted = muted } }.value
        do {
            try await save(API.mute(channel.id, muted))
        } catch {
            await refreshChannel(channel.id)
            throw error
        }
    }

    public func setHidden(_ channel: Channel, _ hidden: Bool) async throws {
        try await save(API.hide(channel.id, hidden))
    }

    public func archive(_ channel: Channel) async throws {
        try await client.send(API.archive(channel.id))
        await refreshChannel(channel.id)
    }

    private func save(_ endpoint: Endpoint<Channel>) async throws {
        let scope = id
        let channel = try await client.send(endpoint)
        await enqueue { db in try db.save(channel, in: scope) }.value
    }

    public func loadCycles(_ teamId: String) async throws {
        let scope = id
        let list = try await client.send(API.cycles(teamId))
        await enqueue { db in try db.replace(list, in: scope) { $0.teamId == teamId } }.value
    }

    public func createPage(under parentId: String?, title: String, icon: String?) async throws -> Page {
        let scope = id
        let page = try await client.send(API.createDocument(scope, parentId: parentId, title: title, icon: icon))
        await enqueue { db in try db.save(page, in: scope) }.value
        schedule(.documents)
        return page
    }

    public func rename(_ page: Page, to title: String, icon: String?) async throws {
        let scope = id
        let saved = try await client.send(API.updateDocument(page.id, title: title, icon: icon))
        await enqueue { db in
            var merged = saved
            merged.markdown = merged.markdown ?? page.markdown
            try db.save(merged, in: scope)
        }.value
    }

    public func delete(_ page: Page) async throws {
        let scope = id
        try await client.send(API.deleteDocument(page.id))
        await enqueue { db in
            var doomed = [page.id]
            var frontier = [page.id]
            let pages = try db.fetch(Page.self, in: scope)
            while let next = frontier.popLast() {
                let children = pages.filter { $0.parentId == next }.map(\.id)
                doomed += children
                frontier += children
            }
            try db.remove(Page.self, keys: doomed, in: scope)
        }.value
        schedule(.favorites)
    }
}
