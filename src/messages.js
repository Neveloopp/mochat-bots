// Traduce el formato de Baileys al de Mochat, en las dos direcciones.
import { encryptMedia } from './crypto.js'

export function imageSize(data) {
  if (data.subarray(1, 4).toString() === 'PNG') return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
  for (let at = 2; data[0] === 0xff && at + 9 < data.length; at += 2 + data.readUInt16BE(at + 2)) {
    if (data[at + 1] >= 0xc0 && data[at + 1] <= 0xc2) return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) }
  }
  return { width: 512, height: 512 }
}

async function media(api, bytes, extra) {
  const { data, key, iv } = encryptMedia(bytes)
  const { id } = await api.upload(data)
  return { blobId: id, key, iv, size: bytes.length, ...extra }
}

export async function toMochat(api, message) {
  const text = message.text ?? message.caption ?? ''
  if (message.react) return { type: 'reaction', content: { target: message.react.key.id, emoji: message.react.text } }
  if (message.poll) return { type: 'poll', content: { question: message.poll.name, options: message.poll.values } }
  if (message.location) {
    const { degreesLatitude: lat, degreesLongitude: lon } = message.location
    return { type: 'text', content: { text: `📍 https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}` } }
  }
  if (message.contacts) return { type: 'text', content: { text: '👤 ' + message.contacts.displayName } }
  if (Buffer.isBuffer(message.sticker)) return { type: 'sticker', content: await media(api, message.sticker, { name: 'sticker.webp', mime: 'image/webp', width: 512, height: 512, sticker: true, caption: text }) }
  if (Buffer.isBuffer(message.image)) return { type: 'image', content: await media(api, message.image, { name: 'foto.jpg', mime: message.mimetype ?? 'image/jpeg', ...imageSize(message.image), caption: text }) }
  if (message.audio && message.ptt) return { type: 'voice', content: await media(api, message.audio, { name: 'voz.m4a', mime: message.mimetype ?? 'audio/mp4', durationMs: (message.seconds ?? 0) * 1000 }) }
  for (const [field, name, mime] of [['audio', 'audio.mp3', 'audio/mpeg'], ['video', 'video.mp4', 'video/mp4'], ['document', 'archivo.bin', 'application/octet-stream']]) {
    if (message[field]) return { type: 'file', content: await media(api, message[field], { name: message.fileName ?? name, mime: message.mimetype ?? mime, caption: text }) }
  }
  if (message.image?.url) return { type: 'text', content: { text, ui: { image: message.image.url } } }
  if (message.sticker?.url) return { type: 'text', content: { text: '', ui: { sticker: message.sticker } } }
  if (message.sections) {
    const items = message.sections.flatMap(section => section.rows).map(row => ({ title: row.title, subtitle: row.description ?? '', data: 'row:' + row.rowId }))
    return { type: 'text', content: { text, ui: { list: { title: message.title ?? message.buttonText ?? '', items } } } }
  }
  if (message.buttons) return { type: 'text', content: { text, ui: { buttons: message.buttons.map(b => [{ text: b.buttonText.displayText, data: b.buttonId }]) } } }
  if (typeof message.text === 'string') return { type: 'text', content: { text, ...(message.ui && { ui: message.ui }) } }
  throw new Error('Tipo de mensaje no soportado: ' + Object.keys(message).join(', '))
}

export function fromPayload({ type, content = {} }) {
  const file = { ...content, mimetype: content.mime, fileName: content.name }
  if (type === 'sticker') return { stickerMessage: file }
  if (type === 'image') return content.sticker ? { stickerMessage: file } : { imageMessage: file }
  if (type === 'voice') return { audioMessage: { ...file, ptt: true } }
  if (type === 'file') {
    const kind = content.mime?.startsWith('audio/') ? 'audioMessage' : content.mime?.startsWith('video/') ? 'videoMessage' : 'documentMessage'
    return { [kind]: file }
  }
  if (type === 'poll') return { pollCreationMessage: { name: content.question, options: content.options.map(optionName => ({ optionName })) } }
  if (type === 'poll_vote') return { pollUpdateMessage: { pollCreationMessageKey: { id: content.target }, selectedOption: content.option } }
  if (type === 'reaction') return { reactionMessage: { key: { id: content.target }, text: content.emoji } }
  if (type === 'edit') return { protocolMessage: { type: 'MESSAGE_EDIT', key: { id: content.target }, editedMessage: { conversation: content.text } } }
  if (type === 'delete') return { protocolMessage: { type: 'REVOKE', key: { id: content.target } } }
  return { conversation: content.text ?? '' }
}

export function fromCallback(data) {
  return data.startsWith('row:')
    ? { listResponseMessage: { singleSelectReply: { selectedRowId: data.slice(4) } } }
    : { buttonsResponseMessage: { selectedButtonId: data } }
}
