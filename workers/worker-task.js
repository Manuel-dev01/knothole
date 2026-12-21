// @ts-check
const b4a = require('b4a')
const Corestore = require('corestore')
const debounce = require('debounceify')
const Hyperswarm = require('hyperswarm')
const ReadyResource = require('ready-resource')
const z32 = require('z32')

const ChatRoom = require('./chat-room')

/** @typedef {import('../shared/protocol').WorkerState} WorkerState */
/** @typedef {import('../shared/protocol').WorkerCommand} WorkerCommand */
/** @typedef {import('../shared/protocol').WorkerEvent} WorkerEvent */
/** @typedef {import('../shared/protocol').Profile} Profile */
/** @typedef {import('../shared/protocol').StickerId} StickerId */
/** @typedef {import('../shared/protocol').ChatMessage} ChatMessage */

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

    this.store = new Corestore(storage)
    this.swarm = new Hyperswarm()
    this.swarm.on('connection', (/** @type {any} */ conn) => {
      this.store.replicate(conn)
      this._peers(1)
      conn.once('close', () => this._peers(-1))
    })

    this.debounceMessages = debounce(() => this._messages())
  }

  async _open() {
    await this.store.ready()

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
    this.room?.cancelPairing()
    await this.room?.close()
    await this.swarm.destroy()
    await this.store.close()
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
        await this.room.addMessage(text, {
          name: this.profile.name,
          at: Date.now(),
          sticker: this.profile.sticker,
          color: this.profile.color,
          writer: this.room.writerKey
        })
        return
      }

      case 'set-offline': {
        const offline = !!message.offline
        if (offline === this.offline) return
        this.offline = offline
        this._sendState()
        if (offline) await this.swarm.suspend()
        else await this.swarm.resume()
      }
    }
  }

  /** @param {string | null} invite */
  async _enterRoom(invite) {
    if (!this.profile.name) this.profile.name = `User ${Date.now()}`
    this._setState(invite ? 'joining' : 'creating')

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
    this._setState('room')
    await this.debounceMessages()

    // Read by tests through the renderer console (scratch/tools/pkg-pair.mjs).
    console.log(`Storage: ${this.storage}`)
    console.log(`Name: ${this.profile.name}`)
    console.log(`Invite: ${this.invite}`)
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
    this._send({ type: 'messages', messages })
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
