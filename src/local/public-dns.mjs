// This policy applies only to the explicitly selected public downloader.
// Local UI, simulation and trusted loopback engines have different transports.
import { lookup } from 'node:dns'
import { BlockList, isIP } from 'node:net'
import { Refusal } from '../core/codec.mjs'

const restricted = new BlockList()
for (const range of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.31.196.0/24', '192.52.193.0/24',
  '192.88.99.0/24', '192.168.0.0/16', '192.175.48.0/24', '198.18.0.0/15',
  '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4',
  '2001::/23', '2001:db8::/32', '2002::/16', '2620:4f:8000::/48', '3fff::/20'
]) {
  const [address, prefix] = range.split('/')
  restricted.addSubnet(address, Number(prefix), isIP(address) === 4 ? 'ipv4' : 'ipv6')
}
const unicast = new BlockList()
unicast.addSubnet('2000::', 3, 'ipv6')

export function publicAddress(record) {
  const { address, family } = record ?? {}
  if (typeof address !== 'string' || address.includes('%') || isIP(address) !== family) return false
  if (family === 4) return !restricted.check(address, 'ipv4')
  return family === 6 && unicast.check(address, 'ipv6') && !restricted.check(address, 'ipv6')
}

// Run inside the HTTPS connection's own lookup, never in a separate preflight.
// Return only the addresses checked here. SNI, Host and certificate validation
// continue using the original hostname. A mixed answer rejects the entire set.
export function publicLookup(expected, resolve = lookup) {
  return (name, options, done) => {
    const reject = () => done(new Refusal('PUBLIC_DNS_REQUIRED'))
    if (name !== expected) return reject()
    resolve(name + '.', { all: true, order: 'verbatim', family: 0, hints: 0 }, (error, records) => {
      if (error || !Array.isArray(records) || !records.length || records.length > 64 ||
        !records.every(publicAddress)) return reject()
      const matched = records.filter(r => !options.family || options.family === r.family)
      if (!matched.length) return reject()
      if (options.all) done(null, matched)
      else done(null, matched[0].address, matched[0].family)
    })
  }
}
