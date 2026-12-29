// Devuelve las fotos que recibe.
import make from '../src/index.js'
const sock = await make({ server: process.env.SERVER, token: process.env.TOKEN })
sock.ev.on('messages.upsert', async ({ messages: [m] }) => {
  if (m.message.imageMessage) await sock.sendMessage(m.key.remoteJid, { image: await sock.downloadMediaMessage(m), caption: 'Tu foto' })
})
