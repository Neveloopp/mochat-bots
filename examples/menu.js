// SERVER=https://... TOKEN=... node examples/menu.js
import make, { createRouter, keyboard, button, quiz } from '../src/index.js'
const sock = await make({ server: process.env.SERVER, token: process.env.TOKEN })
createRouter(sock)
  .command('start', ({ reply }) => reply({ text: 'Menú', ui: keyboard([button('Cuestionario', 'quiz'), button('Encuesta', 'poll')]) }))
  .action('quiz', ({ reply }) => reply({ text: 'A ver', ui: quiz('¿2 + 2?', ['3', '4'], 1) }))
  .action('poll', ({ reply }) => reply({ poll: { name: '¿Café o té?', values: ['Café', 'Té'] } }))
