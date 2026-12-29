// Signal Protocol (PQXDH + Double Ratchet) con la misma versión de libsignal que la app.
import * as S from '@signalapp/libsignal-client'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { randomInt } from 'node:crypto'

const b64 = bytes => Buffer.from(bytes).toString('base64')
const raw = text => Buffer.from(text, 'base64')
const address = id => S.ProtocolAddress.new(id, 1)

export function createSignal(file, onIdentityChange = () => {}) {
  const fresh = () => ({ identity: b64(S.PrivateKey.generate().serialize()), registrationId: randomInt(1, 16380), sessions: {}, identities: {}, preKeys: {}, signed: {}, kyber: {}, baseKeys: [], nextPreKey: 1 })
  const state = existsSync(file) ? JSON.parse(readFileSync(file)) : fresh()
  const save = () => { writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 }); renameSync(file + '.tmp', file) }
  const load = (table, key, type) => state[table][key] ? type.deserialize(raw(state[table][key])) : null
  const need = (table, key, type) => load(table, key, type) ?? (() => { throw new Error('Falta una clave: ' + table) })()
  const put = async (table, key, record) => { state[table][key] = b64(record.serialize()); save() }
  const identityKey = S.PrivateKey.deserialize(raw(state.identity))

  const sessions = new (class extends S.SessionStore {
    saveSession(a, record) { return put('sessions', a.name(), record) }
    async getSession(a) { return load('sessions', a.name(), S.SessionRecord) }
    async getExistingSessions(list) { return list.map(a => need('sessions', a.name(), S.SessionRecord)) }
  })()
  const identities = new (class extends S.IdentityKeyStore {
    async getIdentityKey() { return identityKey }
    async getLocalRegistrationId() { return state.registrationId }
    async saveIdentity(a, key) {
      const value = b64(key.serialize()), old = state.identities[a.name()]
      state.identities[a.name()] = value
      save()
      if (old && old !== value) onIdentityChange(a.name())
      return old && old !== value ? S.IdentityChange.ReplacedExisting : S.IdentityChange.NewOrUnchanged
    }
    // Como en las apps de Signal: una identidad nueva se acepta y se avisa.
    async isTrustedIdentity() { return true }
    async getIdentity(a) { return load('identities', a.name(), S.PublicKey) }
  })()
  const preKeys = new (class extends S.PreKeyStore {
    savePreKey(id, record) { return put('preKeys', id, record) }
    async getPreKey(id) { return need('preKeys', id, S.PreKeyRecord) }
    async removePreKey(id) { delete state.preKeys[id]; save() }
  })()
  const signed = new (class extends S.SignedPreKeyStore {
    saveSignedPreKey(id, record) { return put('signed', id, record) }
    async getSignedPreKey(id) { return need('signed', id, S.SignedPreKeyRecord) }
  })()
  const kyber = new (class extends S.KyberPreKeyStore {
    saveKyberPreKey(id, record) { return put('kyber', id, record) }
    async getKyberPreKey(id) { return need('kyber', id, S.KyberPreKeyRecord) }
    async markKyberPreKeyUsed(id, signedId, baseKey) {
      const mark = `${id}:${signedId}:${b64(baseKey.serialize())}`
      if (state.baseKeys.includes(mark)) throw new Error('Clave base repetida')
      state.baseKeys = [...state.baseKeys.slice(-500), mark]
      save()
    }
  })()

  let queue = Promise.resolve()
  const locked = task => { const next = queue.then(task); queue = next.catch(() => {}); return next }

  const createPreKeys = async (count = 100) => {
    const out = []
    for (let i = 0; i < count; i++) {
      const id = state.nextPreKey++, key = S.PrivateKey.generate()
      await preKeys.savePreKey(id, S.PreKeyRecord.new(id, key.getPublicKey(), key))
      out.push({ id, key: b64(key.getPublicKey().serialize()) })
    }
    return out
  }

  return {
    createPreKeys,
    preKeyCount: () => Object.keys(state.preKeys).length,
    async publishableKeys() {
      if (!state.signed[1]) {
        const key = S.PrivateKey.generate()
        await signed.saveSignedPreKey(1, S.SignedPreKeyRecord.new(1, Date.now(), key.getPublicKey(), key, identityKey.sign(key.getPublicKey().serialize())))
        const pair = S.KEMKeyPair.generate()
        await kyber.saveKyberPreKey(1, S.KyberPreKeyRecord.new(1, Date.now(), pair, identityKey.sign(pair.getPublicKey().serialize())))
      }
      const s = await signed.getSignedPreKey(1), k = await kyber.getKyberPreKey(1)
      return {
        registrationId: state.registrationId,
        identityKey: b64(identityKey.getPublicKey().serialize()),
        signed: { id: 1, key: b64(s.publicKey().serialize()), signature: b64(s.signature()) },
        kyber: { id: 1, key: b64(k.publicKey().serialize()), signature: b64(k.signature()) },
        preKeys: await createPreKeys(),
      }
    },
    hasSession: id => !!state.sessions[id],
    openSession: (me, peer, b) => locked(() => S.processPreKeyBundle(S.PreKeyBundle.new(
      b.registrationId, 1, b.preKey?.id ?? null, b.preKey ? S.PublicKey.deserialize(raw(b.preKey.key)) : null,
      b.signed.id, S.PublicKey.deserialize(raw(b.signed.key)), raw(b.signed.signature), S.PublicKey.deserialize(raw(b.identityKey)),
      b.kyber.id, S.KEMPublicKey.deserialize(raw(b.kyber.key)), raw(b.kyber.signature)), address(peer), address(me), sessions, identities)),
    encrypt: (me, peer, text) => locked(async () => {
      const message = await S.signalEncrypt(Buffer.from(text), address(peer), address(me), sessions, identities)
      return { kind: message.type(), body: b64(message.serialize()) }
    }),
    decrypt: (me, peer, kind, body) => locked(async () => Buffer.from(kind === 3
      ? await S.signalDecryptPreKey(S.PreKeySignalMessage.deserialize(raw(body)), address(peer), address(me), sessions, identities, preKeys, signed, kyber)
      : await S.signalDecrypt(S.SignalMessage.deserialize(raw(body)), address(peer), address(me), sessions, identities)).toString()),
  }
}
