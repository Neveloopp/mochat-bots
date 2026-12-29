export class MochatError extends Error {}

export function createApi(server, token) {
  const base = `${server.replace(/\/$/, '')}/bot/${token}`
  const read = async response => {
    const reply = await response.json()
    if (!reply.ok) throw new MochatError(reply.error)
    return reply.result
  }
  return {
    call: async (method, body = {}) => read(await fetch(`${base}/${method}`, { method: 'POST', body: JSON.stringify(body) })),
    upload: async data => read(await fetch(`${base}/upload`, { method: 'POST', body: data, headers: { 'content-type': 'application/octet-stream' } })),
    async download(id) {
      const response = await fetch(`${base}/download/${id}`)
      if (!response.ok) throw new MochatError('No se pudo descargar el archivo')
      return Buffer.from(await response.arrayBuffer())
    },
  }
}
