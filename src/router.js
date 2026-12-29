// Enrutador de comandos y botones.
export function createRouter(sock) {
  const commands = new Map(), actions = new Map()
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      const data = m.message.buttonsResponseMessage?.selectedButtonId ?? m.message.listResponseMessage?.singleSelectReply.selectedRowId
      const [word, ...args] = (data ?? m.message.conversation ?? m.message.extendedTextMessage?.text ?? m.message.imageMessage?.caption ?? '').split(data ? ':' : /\s+/)
      const handler = (data ? actions : commands).get(word.split('@')[0])
      if (!handler) continue
      const reply = content => sock.sendMessage(m.key.remoteJid, content)
      try { await handler({ m, args, reply, sock }) } catch (error) { sock.ev.emit('error', error) }
    }
  })
  return {
    command(name, handler) { commands.set('/' + name, handler); return this },
    action(name, handler) { actions.set(name, handler); return this },
  }
}
