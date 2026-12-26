// mochat-baileys: bots de Mochat con una API parecida a Baileys. Node 22+, sin dependencias.
import { EventEmitter } from 'node:events'
import { createPrivateKey, createPublicKey, generateKeyPairSync, diffieHellman, createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

export default async function makeMochatSocket({ server, token, keyFile = 'bot-key.pem' }) {
  if (!existsSync(keyFile)) writeFileSync(keyFile, generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  const privateKey = createPrivateKey(readFileSync(keyFile))
  const call = async (method, body = {}) => {
    const reply = await (await fetch(`${server}/bot/${token}/${method}`, { method: 'POST', body: JSON.stringify(body) })).json()
    if (!reply.ok) throw new Error(reply.error)
    return reply.result
  }
  const secret = key => createHash('sha256').update(diffieHellman({ privateKey, publicKey: createPublicKey({ key: Buffer.from(key, 'base64'), type: 'spki', format: 'der' }) })).digest()
  const seal = (key, text, aad) => {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', secret(key), iv).setAAD(Buffer.from(aad))
    const data = Buffer.concat([cipher.update(text), cipher.final(), cipher.getAuthTag()])
    return { iv: iv.toString('base64'), data: data.toString('base64') }
  }
  const open = (key, box, aad) => {
    const data = Buffer.from(box.data, 'base64')
    const decipher = createDecipheriv('aes-256-gcm', secret(key), Buffer.from(box.iv, 'base64'), { authTagLength: 16 }).setAAD(Buffer.from(aad))
    decipher.setAuthTag(data.subarray(-16))
    return Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString()
  }

  const toPayload = content => {
    if (content.sticker?.url) return { text: '', ui: { sticker: { url: content.sticker.url } } }
    if (content.image?.url) return { text: content.caption ?? '', ui: { image: content.image.url } }
    if (content.sections) return { text: content.text ?? '', ui: { list: { title: content.title ?? content.buttonText ?? '', items: content.sections.flatMap(s => s.rows).map(r => ({ title: r.title, subtitle: r.description ?? '', data: 'row:' + r.rowId })) } } }
    if (content.buttons) return { text: content.text ?? '', ui: { buttons: content.buttons.map(b => [{ text: b.buttonText.displayText, data: b.buttonId }]) } }
    if (typeof content.text === 'string') return { text: content.text, ...(content.ui && { ui: content.ui }) }
    throw new Error('Tipo de mensaje todavía no soportado por Mochat: ' + Object.keys(content).join(', '))
  }

  const sock = {
    ev: new EventEmitter(),
    async sendMessage(jid, content) {
      const target = content.edit?.id
      const sealed = {}
      const plain = JSON.stringify(toPayload(content))
      for (const member of await call('getMembers', { chatId: jid })) if (member.publicKey) sealed[member.id] = seal(member.publicKey, plain, `${jid}|b2u`)
      const [sent] = [await call(target ? 'editMessage' : 'sendMessage', { chatId: jid, messageId: target, sealed })].flat()
      return { key: { remoteJid: jid, fromMe: true, id: target ?? sent.messageId } }
    },
    sendPresenceUpdate: (type, jid) => type === 'composing' ? call('sendTyping', { chatId: jid }) : Promise.resolve(),
    updateProfileName: name => call('setMyProfile', { name }),
    updateProfileStatus: about => call('setMyProfile', { about }),
    end() { running = false },
  }

  await call('setKey', { publicKey: createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64') })
  sock.user = await call('getMe')
  let running = true
  const seen = new Set()
  const poll = async () => {
    sock.ev.emit('connection.update', { connection: 'open' })
    let offset = 0
    while (running) {
      try {
        for (const update of await call('getUpdates', { offset, timeout: 30 })) {
          offset = update.updateId + 1
          try {
            // solo se aceptan mensajes cifrados y no repetidos
            if (!update.sealed || seen.has(update.sealed.iv)) continue
            const plain = open(update.from.publicKey, update.sealed, `${update.chatId}|u2b`)
            seen.add(update.sealed.iv)
            let message
            if (update.messageId) message = plain.startsWith('row:')
              ? { listResponseMessage: { singleSelectReply: { selectedRowId: plain.slice(4) } } }
              : { buttonsResponseMessage: { selectedButtonId: plain } }
            else message = { conversation: JSON.parse(plain).content?.text ?? '' }
            sock.ev.emit('messages.upsert', { type: 'notify', messages: [{
              key: { remoteJid: update.chatId, fromMe: false, id: update.id ?? String(update.updateId), participant: update.from.id },
              message, pushName: update.from.name, messageTimestamp: Math.floor(Date.now() / 1000),
            }] })
          } catch (error) { sock.ev.emit('error', error) }
        }
      } catch (error) {
        sock.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error } })
        await new Promise(resolve => setTimeout(resolve, 3000))
      }
    }
  }
  sock.ev.on('error', error => console.error(error.message))
  setImmediate(poll)
  return sock
}
