import { existsSync } from 'node:fs'
import { availableParallelism, freemem, platform } from 'node:os'
import { PROFILE } from '../protocol/policy.mjs'

// Read-only hints only. Never launch privileged commands or allocate hardware.
export function probeHost() {
  const linux = platform() === 'linux'
  const devices = {
    parent: linux && existsSync('/dev/nitro_enclaves'),
    guest: linux && existsSync('/dev/nsm')
  }
  const cpu = availableParallelism()
  const availableMiB = Math.floor(freemem() / 1048576)
  const { resources } = PROFILE
  return {
    platform: platform(), devices, cpu, availableMiB,
    estimate: { perSlot: resources, unconstrainedSlots: Math.min(Math.floor(cpu / resources.cpu),
      Math.floor(availableMiB / resources.memoryMiB)) },
    hardwareProof: 'unverified', productionSlots: 0, privateIngress: false,
    action: 'synthetic-only', reason: devices.parent || devices.guest ? 'NO_HARDWARE_VERIFIER' : 'NO_DEVICE_HINT'
  }
}
