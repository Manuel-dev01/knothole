// @ts-check
// Presence over a small Protomux channel ('knothole/presence') on every swarm connection,
// next to Corestore replication (both share the connection's mux).
//
//   { type: 'state', state: 'online' | 'away' }  sent on open and whenever ours changes
//   { type: 'ping' } / { type: 'pong' }          heartbeat every PING_MS
//
// Clink's heartbeat rule: a connection can die without a close event (sleep, Wi-Fi gone),
// so if a ping got no pong by the next tick, destroy the connection. Counting ticks rather
// than reading the wall clock keeps a machine that wakes from sleep from misjudging.
// Hyperswarm then redials. "Online" therefore means: connected to *this* device.
const b4a = require('b4a')
const Protomux = require('protomux')

const PROTOCOL = 'knothole/presence'
const PING_MS = 10_000

/** @typedef {'online' | 'away'} OwnState */

/**
 * @typedef {object} Peer
 * @property {string} key remote swarm public key (hex)
 * @property {any} conn
 * @property {any} message protomux message sender
 * @property {OwnState | null} state null until their first state message
 * @property {boolean} awaitingPong
 * @property {any} timer
 * @property {number} lastHeard when anything last arrived from them (for logs only)
 */

class Presence {
  /**
   * @param {{ onchange?: () => void, log?: (line: string) => void, pingMs?: number, lastSeen?: Record<string, number> }} [opts]
   */
  constructor({ onchange = () => {}, log = () => {}, pingMs = PING_MS, lastSeen = {} } = {}) {
    /** @type {OwnState} */
    this.state = 'online'
    this.onchange = onchange
    this.log = log
    this.pingMs = pingMs
    /** @type {Map<string, Peer>} connected peers by swarm key */
    this.peers = new Map()
    /** @type {Map<string, number>} swarm key → when we last stopped being connected */
    this.lastSeen = new Map(Object.entries(lastSeen))
    /** Connections dropped by the heartbeat (for tests and logs). */
    this.heartbeatDrops = 0
  }

  /** Call synchronously from swarm.on('connection'). */
  attach(conn) {
    const key = b4a.toString(conn.remotePublicKey, 'hex')
    const mux = Protomux.from(conn)

    /** @type {Peer} */
    const peer = {
      key,
      conn,
      message: null,
      state: null,
      awaitingPong: false,
      timer: null,
      lastHeard: Date.now()
    }

    const channel = mux.createChannel({
      protocol: PROTOCOL,
      onopen: () => this._send(peer, { type: 'state', state: this.state }),
      onclose: () => {}
    })
    if (!channel) return

    peer.message = channel.addMessage({ onmessage: (buf) => this._onmessage(peer, buf) })
    channel.open()

    peer.timer = setInterval(() => {
      if (peer.awaitingPong) {
        this.heartbeatDrops++
        this.log(
          `heartbeat drop ${short(key)}: nothing heard for ${Date.now() - peer.lastHeard} ms`
        )
        conn.destroy(new Error('Presence heartbeat timed out'))
        return
      }
      peer.awaitingPong = true
      this._send(peer, { type: 'ping' })
    }, this.pingMs)

    conn.once('close', () => {
      clearInterval(peer.timer)
      // Hyperswarm may replace a duplicate connection; only the current one counts.
      if (this.peers.get(key) !== peer) return
      this.peers.delete(key)
      this.lastSeen.set(key, Date.now())
      this.log(`disconnected ${short(key)}`)
      this.onchange()
    })

    this.peers.set(key, peer)
    this.log(`connected ${short(key)}`)
    this.onchange()
  }

  /** @param {OwnState} state */
  setState(state) {
    if (state === this.state) return
    this.state = state
    for (const peer of this.peers.values()) this._send(peer, { type: 'state', state })
  }

  /**
   * @param {string} swarmKey hex
   * @returns {'online' | 'away' | 'offline'}
   */
  stateOf(swarmKey) {
    const peer = this.peers.get(swarmKey)
    if (!peer) return 'offline'
    return peer.state ?? 'online' // connected but no state yet (or an older version)
  }

  /** @param {string} swarmKey hex */
  lastSeenOf(swarmKey) {
    return this.lastSeen.get(swarmKey) ?? null
  }

  destroy() {
    for (const peer of this.peers.values()) clearInterval(peer.timer)
    this.peers.clear()
  }

  /** @param {Peer} peer */
  _send(peer, msg) {
    if (!peer.message) return
    peer.message.send(b4a.from(JSON.stringify(msg)))
  }

  /** @param {Peer} peer */
  _onmessage(peer, buf) {
    let msg
    try {
      msg = JSON.parse(b4a.toString(buf))
    } catch {
      return
    }
    peer.lastHeard = Date.now()
    if (msg.type === 'ping') return this._send(peer, { type: 'pong' })
    if (msg.type === 'pong') {
      peer.awaitingPong = false
      return
    }
    if (msg.type === 'state' && (msg.state === 'online' || msg.state === 'away')) {
      if (peer.state === msg.state) return
      peer.state = msg.state
      this.log(`state ${short(peer.key)} ${msg.state}`)
      this.onchange()
    }
  }
}

/** First 8 hex chars of a swarm key, enough to tell peers apart in a log. */
function short(key) {
  return key.slice(0, 8)
}

module.exports = Presence
