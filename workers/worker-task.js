// @ts-check
const b4a = require('b4a')
const Corestore = require('corestore')
const debounce = require('debounceify')
const Hyperswarm = require('hyperswarm')
const ReadyResource = require('ready-resource')
const z32 = require('z32')

const ChatRoom = require('./chat-room')
const { Delivery, heldByPeers } = require('./delivery')
const Presence = require('./presence')

/** @typedef {import('../shared/protocol').WorkerState} WorkerState */
/** @typedef {import('../shared/protocol').WorkerCommand} WorkerCommand */
/** @typedef {import('../shared/protocol').WorkerEvent} WorkerEvent */
/** @typedef {import('../shared/protocol').Profile} Profile */
/** @typedef {import('../shared/protocol').StickerId} StickerId */
/** @typedef {import('../shared/protocol').ChatMessage} ChatMessage */
/** @typedef {import('../shared/protocol').Member} Member */

/**
 * Local, non-replicated state kept by the entry (chat.js) in app-storage/local.json.
 * @typedef {object} LocalState
 * @property {Record<string, import('./delivery').Tracked>} [delivery]
 * @property {Record<string, number>} [lastSeen] swarm key (hex) → ms
 */

// While messages are queued and a peer is connected, re-check delivery this often, in
// case a peer's progress arrives without the core's 'remote-contiguous-length' event.
const DELIVERY_POLL_MS = 100

// Mirror MAX_NAME_LENGTH and MAX_ROOM_NAME_LENGTH in shared/protocol.ts.
const MAX_NAME_LENGTH = 40
const MAX_ROOM_NAME_LENGTH = 60

const INVALID_INVITE =
  'That doesn’t look like a knothole invite. Check you copied all of it, then try again.'

/**
 * @typedef {object} WorkerTaskOptions
 * @property {string} [invite] test shortcut: join this room at startup
 * @property {boolean} [create] test shortcut: create a room at startup
 * @property {string} [name] test shortcut: use this name
 * @property {Partial<Profile>} [profile] loaded by the entry (chat.js)
 * @property {(profile: Profile) => Promise<void>} [saveProfile]
 * @property {LocalState} [local]
 * @property {(local: LocalState, opts?: { now?: boolean }) => void} [saveLocal] coalesced
 *   unless now=true
 * @property {object} [swarmOpts] extra Hyperswarm options (tests pass a testnet bootstrap)
 */

// The worker's state machine, pushed to the UI as { type: 'state', ... }:
//   lobby    no room yet; waiting for create-room or join-room
//   creating making a new room
//   joining  pairing with an invite (waits until a member of that room is online)
//   room     in the room; messages and the invite are available
class WorkerTask extends ReadyResource {
  /**
   * @param {any} pipe FramedStream to electron/main.js
   * @param {string} storage corestore directory
   * @param {WorkerTaskOptions} [opts]
   */
  constructor(pipe, storage, opts = {}) {
    super()

    this.pipe = pipe
    this.storage = storage
    this.cliInvite = opts.invite || null
    this.cliCreate = !!opts.create
    this.saveProfile = opts.saveProfile || (() => Promise.resolve())

    const saved = opts.profile || {}
    /** @type {Profile} */
    this.profile = {
      name: cleanName(opts.name || saved.name || '') || null,
      sticker: isSticker(saved.sticker) ? saved.sticker : null,
      color: isColor(saved.color) ? saved.color : null
    }

    /** @type {WorkerState} */
    this.state = 'starting'
    /** @type {string | null} */
    this.error = null
    /** @type {string | null} */
    this.invite = null
    /** @type {string | null} */
    this.roomName = null
    /** @type {string | null} name to set once a room we are creating is ready */
    this.pendingRoomName = null
    this.offline = false
    this.peers = 0
    /** @type {ChatRoom | null} */
    this.room = null

    this.swarmOpts = opts.swarmOpts || {}
    this.saveLocal = opts.saveLocal || (() => {})
    const local = opts.local || {}

    this.store = new Corestore(storage)
    /** @type {any} created in _open, once the store can derive our key pair */
    this.swarm = null

    this.presence = new Presence({
      lastSeen: local.lastSeen,
      log: (line) => this._log(line),
      onchange: () => {
        this._persistLocal()
        this.debouncePresence()
      }
    })
    this.delivery = new Delivery({
      records: local.delivery,
      onsave: () => this._persistLocal()
    })
    /** @type {ChatMessage[]} last messages read from the view */
    this.messages = []
    this.deliveryTimer = null

    this.debounceMessages = debounce(() => this._messages())
    this.debouncePresence = debounce(() => this._sendPresence())
  }

  async _open() {
    await this.store.ready()

    // A stable swarm identity: the key pair is derived from this store's primary key, so
    // our member record's swarmKey stays valid across restarts.
    const keyPair = await this.store.createKeyPair('knothole-swarm')
    this.swarm = new Hyperswarm({ keyPair, ...this.swarmOpts })
    this.swarm.on('connection', (/** @type {any} */ conn) => {
      this.store.replicate(conn)
      this.presence.attach(conn) // synchronously, so the peer's channel open isn't rejected
      this._peers(1)
      this._checkDelivery()
      conn.once('close', () => this._peers(-1))
    })

    this.pipe.on('data', (/** @type {Uint8Array} */ data) => {
      this._onCommand(data).catch((/** @type {Error} */ err) =>
        this._setState(this.state, err.message)
      )
    })

    // Don't wait for the room here: joining can take as long as the inviter is
    // offline, and the UI must still get its state in the meantime.
    if (await ChatRoom.hasRoom(this.store)) this._enterRoom(null)
    else if (this.cliInvite) this._enterRoom(this.cliInvite)
    else if (this.cliCreate) this._enterRoom(null)
    else this._setState('lobby')
  }

  async _close() {
    clearInterval(this.deliveryTimer)
    this.presence.destroy()
    // Drop connections first, so peers see us go offline now rather than at their next
    // heartbeat; the rest of closing can take a moment.
    for (const conn of this.swarm?.connections ?? []) conn.destroy()
    this.room?.cancelPairing()
    await this.room?.close()
    // Store before swarm: swarm.destroy() unannounces from the DHT, which took ~15 s when
    // timed on 2026-12-22, longer than electron/main.js waits before it kills the
    // worker. Only that unannounce may get cut off; the data is closed by then.
    await this.store.close()
    await this.swarm?.destroy()
  }

  /** @param {Uint8Array} data */
  async _onCommand(data) {
    /** @type {WorkerCommand} */
    let message
    try {
      message = JSON.parse(b4a.toString(data))
    } catch {
      return
    }

    switch (message.type) {
      case 'quit': {
        this._log('quit')
        this.emit('quit') // the entry (chat.js) runs its goodbye handlers and exits
        return
      }

      case 'get-state': {
        this._sendState()
        if (this.state === 'room') await this.debounceMessages()
        this._send({ type: 'peers', count: this.peers })
        return
      }

      case 'set-profile': {
        const name = cleanName(message.name)
        if (!name) return this._setState(this.state, 'Add a name so people know it’s you.')
        this.profile = {
          name,
          sticker: isSticker(message.sticker) ? message.sticker : this.profile.sticker,
          color: isColor(message.color) ? message.color : this.profile.color
        }
        await this.saveProfile(this.profile)
        this._setState(this.state)
        if (this.state === 'room') await this._writeMember()
        return
      }

      case 'set-visibility': {
        const state = message.visible ? 'online' : 'away'
        if (state !== this.presence.state) {
          this._log(`window ${message.visible ? 'shown' : 'hidden'}: ${state}`)
        }
        this.presence.setState(state)
        this.debouncePresence()
        return
      }

      case 'create-room': {
        if (this.state !== 'lobby') return
        if (!this.profile.name) return this._setState('lobby', 'Add your name first.')
        const roomName = cleanRoomName(message.roomName)
        if (!roomName) return this._setState('lobby', 'Give the room a name.')
        this.pendingRoomName = roomName
        this._enterRoom(null)
        return
      }

      case 'join-room': {
        if (this.state !== 'lobby') return
        if (!this.profile.name) return this._setState('lobby', 'Add your name first.')
        const invite = String(message.invite || '').trim()
        if (!isInvite(invite)) return this._setState('lobby', INVALID_INVITE)
        this._enterRoom(invite)
        return
      }

      case 'cancel-join': {
        // _enterRoom sees the rejected pairing and returns to the lobby.
        if (this.state === 'joining') this.room?.cancelPairing()
        return
      }

      case 'add-message': {
        if (this.state !== 'room' || !this.room) return
        const text = String(message.text || '')
        if (!text.trim()) return
        const at = Date.now()
        const { id, seq } = await this.room.addMessage(text, {
          name: this.profile.name,
          at,
          sticker: this.profile.sticker,
          color: this.profile.color,
          writer: this.room.writerKey
        })
        this.delivery.track(id, seq, at)
        this._log(`queued ${id.slice(0, 8)} (seq ${seq})`)
        // Written straight away: if the app quits right after a send, the message must
        // still show as Queued (with its send time) on the next launch.
        this._persistLocal(true)
        this._checkDelivery()
        this._sendMessages()
        return
      }

      case 'set-offline': {
        const offline = !!message.offline
        if (offline === this.offline) return
        this.offline = offline
        this._log(offline ? 'go offline (toggle)' : 'back online (toggle)')
        this._sendState()
        if (offline) await this.swarm.suspend()
        else await this.swarm.resume()
        this.debouncePresence()
      }
    }
  }

  /** @param {string | null} invite */
  async _enterRoom(invite) {
    if (!this.profile.name) this.profile.name = `User ${Date.now()}`
    this._setState(invite ? 'joining' : 'creating')
    this._log(invite ? 'joining a room' : 'creating a room')

    const room = new ChatRoom(this.store, this.swarm, invite)
    room.on('update', () => this.debounceMessages())
    this.room = room

    try {
      await room.ready()
    } catch (err) {
      this.room = null
      this.pendingRoomName = null
      await room.close().catch(() => {})
      const cancelled = /** @type {any} */ (err).code === 'PAIRING_CANCELLED'
      const reason = /** @type {Error} */ (err).message
      this._setState('lobby', cancelled ? null : 'Could not open the room: ' + reason)
      return
    }

    if (this.pendingRoomName) {
      await room.setRoomName(this.pendingRoomName)
      this.pendingRoomName = null
    }
    this.invite = await room.getInvite()
    this.roomName = await room.getRoomName()
    if (!this.roomName && invite) {
      // Just joined: the creator's room-info record may not be in our view yet.
      await room.update()
      this.roomName = await room.getRoomName()
    }
    await this._writeMember()

    // Delivery: the hint may predate this run, so anything it covers at boot is "sent,
    // time unknown". After that, learn of progress as it happens.
    this.delivery.update(heldByPeers(room.localCore), { timeKnown: false })
    room.localCore.on('remote-contiguous-length', () => this._checkDelivery())
    room.on('update', () => this._checkDelivery())
    this.deliveryTimer = setInterval(() => {
      if (this.peers > 0 && this.delivery.queued > 0) this._checkDelivery()
    }, DELIVERY_POLL_MS)

    this._setState('room')
    await this.debounceMessages()
    await this._sendPresence()

    // Read by the packaged-build check through the renderer console (TESTING.md).
    console.log(`Storage: ${this.storage}`)
    console.log(`Name: ${this.profile.name}`)
    console.log(`Invite: ${this.invite}`)
    this._log(
      `in the room; my swarm key ${b4a.toString(this.swarm.keyPair.publicKey, 'hex').slice(0, 8)}`
    )
  }

  /**
   * @param {WorkerState} state
   * @param {string | null} [error]
   */
  _setState(state, error = null) {
    this.state = state
    this.error = error
    this._sendState()
  }

  _sendState() {
    this._send({
      type: 'state',
      state: this.state,
      profile: this.profile,
      room:
        this.state === 'room' && this.room && this.invite
          ? { invite: this.invite, name: this.roomName, writerKey: this.room.writerKey }
          : null,
      error: this.error,
      offline: this.offline
    })
  }

  /** @param {WorkerEvent} message */
  _send(message) {
    this.pipe.write(JSON.stringify(message))
  }

  /** @param {number} delta */
  _peers(delta) {
    this.peers += delta
    this._send({ type: 'peers', count: this.peers })
  }

  async _messages() {
    if (this.state !== 'room' || !this.room) return
    const roomName = await this.room.getRoomName()
    if (roomName !== this.roomName) {
      this.roomName = roomName
      this._sendState()
    }
    /** @type {ChatMessage[]} */
    const messages = await this.room.getMessages()
    messages.sort((a, b) => (a.info?.at ?? 0) - (b.info?.at ?? 0))
    this.messages = messages
    this._sendMessages()
    this.debouncePresence() // member records arrive through the same updates
  }

  _sendMessages() {
    if (this.state !== 'room') return
    const messages = this.messages.map((m) => ({ ...m, delivery: this.delivery.status(m.id) }))
    this._send({ type: 'messages', messages, queued: this.delivery.queued })
  }

  _checkDelivery() {
    if (!this.room || !this.room.opened) return
    const waiting = []
    for (const [id, r] of this.delivery.records) if (!r.sent) waiting.push(id)
    if (this.delivery.update(heldByPeers(this.room.localCore)) === 0) return
    for (const id of waiting) {
      const status = this.delivery.status(id)
      if (status?.state === 'sent') this._log(`sent ${id.slice(0, 8)} after ${status.ms} ms`)
    }
    this._sendMessages()
  }

  /**
   * Timestamped event line on stdout, which reaches the renderer console (and, with
   * ELECTRON_ENABLE_LOGGING, the terminal). For measuring runs across machines, where
   * the UI can't be driven by a script. Only keys, ids and timings: no message text.
   * @param {string} line
   */
  _log(line) {
    console.log(`[knothole] ${new Date().toISOString()} ${line}`)
  }

  // Our member record: name, sticker and the swarm key peers will see us connect with.
  async _writeMember() {
    if (!this.room || !this.profile.name) return
    await this.room.setMember({
      swarmKey: this.swarm.keyPair.publicKey,
      name: this.profile.name,
      sticker: this.profile.sticker,
      color: this.profile.color
    })
  }

  async _sendPresence() {
    if (this.state !== 'room' || !this.room) return
    const records = await this.room.getMembers()
    const myKey = this.room.writerKey
    /** @type {Member[]} */
    const members = records.map((/** @type {any} */ r) => {
      const writerKey = b4a.toString(r.writerKey, 'hex')
      const swarmKey = b4a.toString(r.swarmKey, 'hex')
      const you = writerKey === myKey
      return {
        writerKey,
        name: r.name,
        sticker: r.sticker ?? null,
        color: r.color ?? null,
        you,
        state: you
          ? this.offline
            ? 'offline'
            : this.presence.state
          : this.presence.stateOf(swarmKey),
        lastSeen: you ? null : this.presence.lastSeenOf(swarmKey)
      }
    })
    this._send({ type: 'presence', members })
  }

  /** @param {boolean} [now] write at once instead of coalescing */
  _persistLocal(now = false) {
    this.saveLocal(
      {
        delivery: this.delivery.toJSON(),
        lastSeen: Object.fromEntries(this.presence.lastSeen)
      },
      { now }
    )
  }
}

/** @param {unknown} text */
function cleanName(text) {
  return String(text ?? '')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
}

/** @param {unknown} text */
function cleanRoomName(text) {
  return String(text ?? '')
    .trim()
    .slice(0, MAX_ROOM_NAME_LENGTH)
}

/**
 * Format check only; the UI falls back to a default drawing for ids it doesn't know.
 * @param {unknown} id
 * @returns {id is StickerId}
 */
function isSticker(id) {
  return typeof id === 'string' && /^[a-z]{1,16}$/.test(id)
}

/**
 * @param {unknown} color
 * @returns {color is string}
 */
function isColor(color) {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)
}

/**
 * A blind-pairing invite is z32 text that decodes to bytes; anything else is a typo.
 * @param {string} text
 */
function isInvite(text) {
  if (!/^[a-km-uw-z13-9]+$/.test(text)) return false
  try {
    return z32.decode(text).byteLength > 0
  } catch {
    return false
  }
}

module.exports = WorkerTask
