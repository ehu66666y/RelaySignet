// Internal test process. It cannot be used as a remotely configurable gateway.
import { insist, safeCode } from '../core/codec.mjs'
import { pickExperiment } from './cases.mjs'
import { makeProvider } from './provider.mjs'
import { makeHost, makeWorker } from './peers.mjs'

if (!process.send) process.exit(2)
const factories = { provider: makeProvider, host: makeHost, worker: makeWorker }
let peer
process.on('disconnect', () => process.exit(0))
process.on('message', async ({ command, data }) => {
  try {
    let result
    if (command === 'start') {
      insist(!peer, 'POOL_IDS_ONLY')
      if (data.role === 'archive' && data.scenario === 'public-kit') {
        const { makeArchive } = await import('./work-station.mjs')
        peer = await makeArchive()
      } else if (data.scenario === 'native-loopback-v1') {
        const { makeNativePeer } = await import('../native/peers.mjs')
        peer = await makeNativePeer(data.role, data.settings)
      } else {
        insist(Object.hasOwn(factories, data.role), 'POOL_IDS_ONLY')
        peer = await factories[data.role](pickExperiment(data.scenario), data.settings)
      }
      result = peer.setup
    } else if (command === 'configure') await peer.configure(data)
    else if (command === 'report') result = peer.report()
    else if (command === 'close') await peer?.close()
    else throw new Error()
    process.send({ ok: true, result })
  } catch (error) {
    process.send({ ok: false, code: safeCode(error) })
  }
})
