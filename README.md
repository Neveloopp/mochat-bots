# Librerías de bots para Mochat
Crea el bot con @botfather en Mochat y usa su token.

- `senion/` — Senion (sin cifrado de extremo a extremo): `MOCHAT_SERVER=... MOCHAT_TOKEN=... sen run senion/bot.sen`
- `node/` — Node 22 con cifrado (ECDH P-256 + AES-256-GCM): `SERVER=... TOKEN=... node node/eco.mjs`
  Guarda `bot-key.pem` en privado y nunca lo subas.

`ui` admite: buttons, pages, list, carousel, quiz, image, progress, checklist, input, sticker, stickerPack.
Backend y app: https://github.com/Neveloopp/mochat
