// TOKEN=... SERVER=https://... node eco.mjs
import { createBot } from './mochat-bot.mjs'
const bot = await createBot(process.env.SERVER, process.env.TOKEN)
await bot.poll(u => bot.send(u.chatId, u.data ?? u.message.content?.text ?? '', { buttons: [[{ text: 'Otra vez', data: 'otra' }]] }))
