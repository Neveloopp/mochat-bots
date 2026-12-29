import { EventEmitter } from 'node:events'
import { createApi } from './api.js'
import { randomUUID } from 'node:crypto'
import { decryptMedia } from './crypto.js'
import { createSignal } from './signal.js'
import { toMochat, fromPayload, fromCallback } from './messages.js'

export default async function makeMochatSocket({ server, token, authFile = 'bot-auth.json' }) {
  const api = createApi(server, token)
  const ev = new EventEmitter()
  const signal = createSignal(authFile, id => ev.emit('identity.changed', { id }))
  ev.on('error', error => console.error(error.message))
  let running = true

  // Cada persona recibe su propio cifrado; el servidor no ve tipo ni contenido.
  const deliver = async (chatId, type, content, replyTo) => {
    const id = randomUUID(), envelopes = []
    for (const member of await api.call('getMembers', { chatId })) {
      try {
        if (!signal.hasSession(member.id)) await signal.openSession(sock.user.id, member.id, await api.call('getKeys', { userId: member.id }))
        envelopes.push({ to: member.id, ...await signal.encrypt(sock.user.id, member.id, JSON.stringify({ v: 1, id, chatId, type, content, createdAt: Date.now(), replyTo })) })
      } catch (error) { ev.emit('error', error) }
    }
    if (!envelopes.length) throw new Error('Nadie en este chat puede recibir mensajes cifrados')
    await api.call('sendEnvelopes', { chatId, messageId: id, envelopes })
    return id
  }

  const sock = {
    ev,
    api,
    async sendMessage(jid, message, options = {}) {
      if (message.delete) {
        await deliver(jid, 'delete', { target: message.delete.id })
        return { key: message.delete }
      }
      const { type, content } = await toMochat(api, message)
      if (message.edit) {
        await deliver(jid, 'bot_edit', { ...content, target: message.edit.id })
        return { key: message.edit }
      }
      return { key: { remoteJid: jid, fromMe: true, id: await deliver(jid, type, content, options.quoted?.key.id) } }
    },
    downloadMediaMessage: async message => {
      const content = Object.values(message.message)[0]
      return decryptMedia(await api.download(content.blobId), content)
    },
    sendPresenceUpdate: (type, jid) => type === 'composing' ? api.call('sendTyping', { chatId: jid }) : Promise.resolve(),
    async groupMetadata(jid) {
      const chat = await api.call('getChat', { chatId: jid })
      return { id: chat.id, subject: chat.title, desc: chat.about, participants: chat.members.map(m => ({ id: m.id, admin: m.role === 'member' ? null : m.role === 'owner' ? 'superadmin' : 'admin' })) }
    },
    async groupParticipantsUpdate(jid, participants, action) {
      const results = []
      for (const userId of participants) {
        try { await api.call('updateParticipant', { chatId: jid, userId, action }); results.push({ jid: userId, status: '200' }) } catch (error) { results.push({ jid: userId, status: '403', error: error.message }) }
      }
      return results
    },
    groupUpdateSubject: (jid, title) => api.call('updateGroup', { chatId: jid, title }),
    groupUpdateDescription: (jid, about) => api.call('updateGroup', { chatId: jid, about }),
    groupSettingUpdate: (jid, setting) => api.call('updateGroup', { chatId: jid, settings: { announcement: { send: 'admins' }, not_announcement: { send: 'all' }, locked: { edit: 'admins' }, unlocked: { edit: 'all' } }[setting] }),
    groupInviteCode: async jid => (await api.call('inviteCode', { chatId: jid })).code,
    groupRevokeInvite: async jid => (await api.call('inviteCode', { chatId: jid, revoke: true })).code,
    groupAcceptInvite: async code => (await api.call('joinGroup', { code })).chatId,
    groupRequestParticipantsList: async jid => (await api.call('joinRequests', { chatId: jid })).requests.map(r => ({ jid: r.id })),
    async groupRequestParticipantsUpdate(jid, participants, action) {
      for (const userId of participants) await api.call('answerRequest', { chatId: jid, userId, accept: action === 'approve' })
      return participants.map(userId => ({ jid: userId, status: '200' }))
    },
    profilePictureUrl: async jid => (await api.call('getProfile', { userId: jid })).avatar ?? undefined,
    groupLeave: jid => api.call('leaveChat', { chatId: jid }),
    updateProfileName: name => api.call('setMyProfile', { name }),
    updateProfileStatus: about => api.call('setMyProfile', { about }),
    setMyCommands: commands => api.call('setMyCommands', { commands }),
    end() { running = false },
  }

  const receive = async update => {
    // Solo Signal: se descarta todo lo demás. libsignal rechaza repeticiones.
    if (update.system) {
      const { event, userId } = update.system
      const action = { added: 'add', removed: 'remove', left: 'remove', promoted: 'promote', demoted: 'demote' }[event]
      if (action) ev.emit('group-participants.update', { id: update.chatId, participants: [userId], action, author: update.from.id })
      else ev.emit('groups.update', [{ id: update.chatId, subject: update.system.title }])
      return
    }
    if (!update.signal) return
    const payload = JSON.parse(await signal.decrypt(sock.user.id, update.from.id, update.signal.kind, update.signal.body))
    if (payload.chatId !== update.chatId) throw new Error('El mensaje pertenece a otro chat')
    if (signal.preKeyCount() < 20) await api.call('addPreKeys', { preKeys: await signal.createPreKeys() })
    if (['receipt', 'sender_key', 'identity'].includes(payload.type)) return
    let message = payload.type === 'callback' ? fromCallback(payload.content.data) : fromPayload(payload)
    const text = payload.content?.text ?? ''
    const context = {}
    if (payload.quoted) Object.assign(context, { stanzaId: payload.quoted.id, participant: payload.quoted.senderId, quotedMessage: fromPayload(payload.quoted) })
    if (text.includes('@')) {
      const names = new Set([...text.matchAll(/@([a-z0-9_]+)/gi)].map(match => match[1].toLowerCase()))
      context.mentionedJid = (await api.call('getChat', { chatId: update.chatId })).members.filter(m => names.has(m.username.toLowerCase())).map(m => m.id)
    }
    if (Object.keys(context).length) {
      if ('conversation' in message) message = { extendedTextMessage: { text: message.conversation, contextInfo: context } }
      else Object.values(message)[0].contextInfo = context
    }
    ev.emit('messages.upsert', { type: 'notify', messages: [{
      key: { remoteJid: update.chatId, fromMe: false, id: payload.id, participant: update.from.id },
      message,
      pushName: update.from.name,
      messageTimestamp: Math.floor(Date.now() / 1000),
    }] })
  }

  sock.user = await api.call('getMe')
  await api.call('setKeys', await signal.publishableKeys())
  setImmediate(async () => {
    ev.emit('connection.update', { connection: 'open' })
    let offset = 0
    while (running) {
      try {
        for (const update of await api.call('getUpdates', { offset, timeout: 30 })) {
          offset = update.updateId + 1
          try { await receive(update) } catch (error) { ev.emit('error', error) }
        }
      } catch (error) {
        ev.emit('connection.update', { connection: 'close', lastDisconnect: { error } })
        await new Promise(resolve => setTimeout(resolve, 3000))
      }
    }
  })
  return sock
}
