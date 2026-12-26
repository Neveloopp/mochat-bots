# mochat-baileys
Bots para [Mochat](https://github.com/Neveloopp/mochat) con una API parecida a Baileys. Crea el bot con @botfather.

    npm install github:Neveloopp/mochat-bots
    SERVER=https://... TOKEN=... node example.mjs

## Compatible
`ev.on('messages.upsert' | 'connection.update')`, `sendMessage` con text, edit, buttons, sections (listas), image {url}, sticker {url}; `sendPresenceUpdate('composing')`, `updateProfileName/Status`.

## Todavía no
Audio, vídeo, documentos, ubicación, contactos, encuestas, reacciones, borrado, citas, administración de grupos ni QR. Recibe solo texto y botones.

## Cifrado
ECDH P-256 + AES-256-GCM ligado al chat y al sentido; rechaza texto plano. Claves fijas (sin secreto hacia adelante) y el servidor reparte la primera clave pública. No ha pasado una auditoría externa. Guarda `bot-key.pem` en privado.
