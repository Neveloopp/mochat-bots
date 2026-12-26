// SDK de bots de Mochat con cifrado (Node 22). Guarda bot-key.pem junto al bot: si se pierde, cambia la identidad.
import { createPrivateKey, createPublicKey, generateKeyPairSync, diffieHellman, createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

export async function createBot(server, token, keyFile = 'bot-key.pem') {
  if (!existsSync(keyFile)) writeFileSync(keyFile, generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  const privateKey = createPrivateKey(readFileSync(keyFile))
  const call = async (method, body = {}) => {
    const reply = await (await fetch(`${server}/bot/${token}/${method}`, { method: 'POST', body: JSON.stringify(body) })).json()
    if (!reply.ok) throw new Error(reply.error)
    return reply.result
  }
  await call('setKey', { publicKey: createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64') })
  const secret = key => createHash('sha256').update(diffieHellman({ privateKey, publicKey: createPublicKey({ key: Buffer.from(key, 'base64'), type: 'spki', format: 'der' }) })).digest()
  const seal = (key, text) => {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', secret(key), iv)
    const data = Buffer.concat([cipher.update(text), cipher.final(), cipher.getAuthTag()])
    return { iv: iv.toString('base64'), data: data.toString('base64') }
  }
  const open = (key, box) => {
    const data = Buffer.from(box.data, 'base64'), decipher = createDecipheriv('aes-256-gcm', secret(key), Buffer.from(box.iv, 'base64'))
    decipher.setAuthTag(data.subarray(-16))
    return Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString()
  }
  return {
    call,
    async send(chatId, text, ui) {
      const sealed = {}
      for (const member of await call('getMembers', { chatId })) if (member.publicKey) sealed[member.id] = seal(member.publicKey, JSON.stringify({ text, ...(ui && { ui }) }))
      return call('sendMessage', { chatId, sealed })
    },
    async edit(chatId, messageId, text, ui) {
      const sealed = {}
      for (const member of await call('getMembers', { chatId })) if (member.publicKey) sealed[member.id] = seal(member.publicKey, JSON.stringify({ text, ...(ui && { ui }) }))
      return call('editMessage', { chatId, messageId, sealed })
    },
    async poll(handler) {
      let offset = 0
      for (;;) for (const update of await call('getUpdates', { offset, timeout: 30 })) {
        offset = update.updateId + 1
        try {
          const key = update.from.publicKey
          if (update.sealed) {
            const plain = open(key, update.sealed)
            if (update.messageId) update.data = plain
            else update.message = JSON.parse(plain)
          }
          await handler(update)
        } catch (error) { console.error(error.message) }
      }
    },
  }
}
