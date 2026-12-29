import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const gcm = (key, iv, data, aad) => {
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  if (aad) cipher.setAAD(Buffer.from(aad))
  return Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()])
}
const ungcm = (key, iv, data, aad) => {
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 })
  if (aad) decipher.setAAD(Buffer.from(aad))
  decipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()])
}

// Archivos: clave nueva por archivo, mismo formato que la app.
export function encryptMedia(bytes) {
  const key = randomBytes(32), iv = randomBytes(12)
  return { data: gcm(key, iv, bytes), key: key.toString('base64'), iv: iv.toString('base64') }
}
export const decryptMedia = (data, { key, iv }) => ungcm(Buffer.from(key, 'base64'), Buffer.from(iv, 'base64'), data)

