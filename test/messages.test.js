import test from 'node:test'
import assert from 'node:assert/strict'
import { toMochat, fromPayload, fromCallback } from '../src/messages.js'
import { encryptMedia, decryptMedia } from '../src/crypto.js'

test('traduce envíos', async () => {
  assert.equal((await toMochat(null, { poll: { name: 'a', values: ['1', '2'] } })).type, 'poll')
  assert.equal((await toMochat(null, { react: { text: '👍', key: { id: 'x' } } })).content.target, 'x')
  await assert.rejects(toMochat(null, { nada: 1 }))
})
test('traduce recepciones', () => {
  assert.equal(fromPayload({ type: 'file', content: { mime: 'video/mp4' } }).videoMessage.mimetype, 'video/mp4')
  assert.equal(fromCallback('row:7').listResponseMessage.singleSelectReply.selectedRowId, '7')
})
test('cifra archivos y detecta cambios', () => {
  const box = encryptMedia(Buffer.from('hola'))
  assert.equal(decryptMedia(box.data, box).toString(), 'hola')
  box.data[0] ^= 1
  assert.throws(() => decryptMedia(box.data, box))
})
