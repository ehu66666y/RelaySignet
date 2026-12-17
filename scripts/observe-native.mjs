// Optional interactive experiment. A local signing collector is isolated
// from the three relay peers. Nothing from stdin enters the model payload.
import { generateKeyPairSync } from 'node:crypto'
import { createInterface } from 'node:readline'
import { clearInterval, setInterval } from 'node:timers'
import { pin, pulseInterval } from '../src/alerts/protocol.mjs'
import { random, safeCode } from '../src/core/codec.mjs'
import { serve } from '../src/local/http.mjs'
import { attachObserver } from '../src/local/observer.mjs'
import { compareNative } from '../src/native/compare.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const trust = pin(publicKey, random(16))
const server = await serve(0, trust, { lab: true })
let input
let timer
try {
  const send = await attachObserver(Number(new URL(server.url).port), privateKey, trust.channel)
  await send('pulse')
  console.log('RelaySignet · ' + server.url)
  console.log('Synthetic Responses test only. Open the UI, then press Enter here to run. Type q to stop.')
  input = createInterface({ input: process.stdin, terminal: false })
  timer = setInterval(() => {
    send('pulse').catch(() => { clearInterval(timer); input.close() })
  }, pulseInterval)
  for await (const line of input) {
    if (line.trim() === 'q') break
    if (line.trim()) continue
    const report = await compareNative('responses', undefined, send)
    for (const world of report.paths[0].worlds) {
      console.log(world.world, 'reads', world.ownerLiveReads, 'exports', world.ownerFullExports)
    }
    console.log('Done. Check Alerts in the UI. Enter to repeat, q to stop.')
  }
} catch (error) {
  console.error('Experiment stopped · ' + safeCode(error))
  process.exitCode = 1
} finally {
  clearInterval(timer)
  input?.close()
  await server.close()
}
