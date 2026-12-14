import { timingSafeEqual } from 'node:crypto'

// Pure admission primitives for the loopback private producer bridge.
// Origin is browser-origin protection, not authentication of a non-browser client.
export function allowLocalUpgrade({ host, origin, remoteAddress }, { expectedHost, allowedOrigins }) {
  return (
    (remoteAddress === '127.0.0.1' ||
      remoteAddress === '::1' ||
      remoteAddress === '::ffff:127.0.0.1') &&
    typeof host === 'string' &&
    host === expectedHost &&
    typeof origin === 'string' &&
    allowedOrigins.includes(origin)
  )
}

export function tokenMatches(actual, expected) {
  if (
    typeof actual !== 'string' ||
    typeof expected !== 'string' ||
    !/^[-_A-Za-z0-9]{43}$/.test(actual) ||
    !/^[-_A-Za-z0-9]{43}$/.test(expected)
  ) {
    return false
  }
  return timingSafeEqual(Buffer.from(actual, 'ascii'), Buffer.from(expected, 'ascii'))
}

// Role must be obtained from server-authenticated session, never a client field.
// These are HAI commands, not raw obs-websocket RPC names.
const permissions = Object.freeze({
  performer: new Set(['status', 'disable-effect']),
  operator: new Set([
    'status',
    'disable-effect',
    'select-approved-revision',
    'set-program-scene',
  ]),
  producer: new Set([
    'status',
    'disable-effect',
    'select-approved-revision',
    'set-program-scene',
    'start-record',
    'stop-record',
    'start-stream',
    'stop-stream',
  ]),
})

export function allowedCommand(role, command) {
  return (
    typeof role === 'string' &&
    Object.hasOwn(permissions, role) &&
    typeof command === 'string' &&
    permissions[role].has(command)
  )
}
