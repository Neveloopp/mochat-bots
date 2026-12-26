// SERVER=https://... TOKEN=... node example.mjs
import makeMochatSocket from './index.mjs'
const sock = await makeMochatSocket({ server: process.env.SERVER, token: process.env.TOKEN })
sock.ev.on('messages.upsert', async ({ messages: [m] }) => {
  const picked = m.message.buttonsResponseMessage?.selectedButtonId
  await sock.sendMessage(m.key.remoteJid, picked
    ? { text: 'Elegiste ' + picked }
    : { text: 'Hola ' + m.pushName, buttons: [{ buttonId: 'si', buttonText: { displayText: 'Sí' } }] })
})
