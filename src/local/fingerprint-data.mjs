import { readFile } from 'node:fs/promises'
import { decode, insist } from '../core/codec.mjs'
import { pins } from '../fingerprint/pins.mjs'
import { checkData } from '../fingerprint/integrity.mjs'

export async function resource(name) {
  insist(Object.hasOwn(pins, name), 'FINGERPRINT_RESOURCE')
  const url = new URL('../../data/fingerprint/' + name + '.json', import.meta.url)
  const data = JSON.parse(decode(await readFile(url)))
  return checkData(name, data)
}
