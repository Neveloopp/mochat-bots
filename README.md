# mochat-baileys
Bots para Mochat con una API parecida a Baileys. Node 22+. `npm test`; ejemplos en `examples/`.

- Envía: text (+ui), poll, react, edit, delete, image, audio (ptt), video, document, sticker, buttons, sections. location y contacts salen como texto.
- Recibe: texto, imagen, sticker, audio, vídeo, documento, encuesta y voto, reacción, edición, borrado, botones y listas. `downloadMediaMessage(m)`.
- Grupos: groupMetadata, groupLeave. Constructores de interfaz en `src/ui.js`; comandos con `createRouter`.
- No hay: QR, citas, estados, llamadas ni administración de grupos.

Cifrado: Signal Protocol (libsignal 0.110.0, AGPL-3.0). Guarda `bot-auth.json` en privado. Requiere una app con soporte Signal para bots (posterior a 1.21.0).
