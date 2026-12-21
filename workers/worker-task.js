const Corestore = require('corestore')
const debounce = require('debounceify')
const Hyperswarm = require('hyperswarm')
const ReadyResource = require('ready-resource')
const z32 = require('z32')

const ChatRoom = require('./chat-room')

// The worker's state, pushed to the UI as { type: 'state', ... }:
//   lobby    no room yet; waiting for create-room or join-room
//   creating making a new room
//   joining  pairing with an invite (waits until a member of that room is online)
//   room     in the room; messages and the invite are available
class WorkerTask extends ReadyResource {
  constructor(pipe, storage, opts = {}) {
    super()

    this.pipe = pipe
    this.storage = storage
    this.cliInvite = opts.invite || null // test shortcut: join this room at startup
    this.cliCreate = !!opts.create // test shortcut: create a room at startup
    this.profile = opts.profile || {} // { name }, loaded and saved by the entry (chat.js)
    this.saveProfile = opts.saveProfile || (() => Promise.resolve())
    this.name = opts.name || this.profile.name || null

    this.state = 'starting'
    this.error = null
    this.invite = null
    this.peers = 0
    this.room = null

    this.store = new Corestore(storage)
    this.swarm = new Hyperswarm()
    this.swarm.on('connection', (conn) => {
      this.store.replicate(conn)
      this._peers(1)
      conn.once('close', () => this._peers(-1))
    })

    this.debounceMessages = debounce(() => this._messages())
  }

  async _open() {
    await this.store.ready()

    this.pipe.on('data', (data) => {
      this._onCommand(data).catch((err) => this._setState(this.state, err.message))
    })

    // Don't wait for the room here: joining can take as long as the inviter is
    // offline, and the UI must still get its state in the meantime.
    if (await ChatRoom.hasRoom(this.store)) this._enterRoom(null)
    else if (this.cliInvite) this._enterRoom(this.cliInvite)
    else if (this.cliCreate) this._enterRoom(null)
    else this._setState('lobby')
  }

  async _close() {
    await this.room?.close()
    await this.swarm.destroy()
    await this.store.close()
  }

  async _onCommand(data) {
    let message
    try {
      message = JSON.parse(data)
    } catch {
      return
    }

    if (message.type === 'get-state') {
      this._sendState()
      if (this.state === 'room') await this.debounceMessages()
      this._send({ type: 'peers', count: this.peers })
      return
    }

    if (message.type === 'create-room' || message.type === 'join-room') {
      if (this.state !== 'lobby') return
      const name = String(message.name || '').trim()
      if (!name) return this._setState('lobby', 'Enter your name first.')
      let invite = null
      if (message.type === 'join-room') {
        invite = String(message.invite || '').trim()
        if (!isInvite(invite)) return this._setState('lobby', 'That invite is not valid.')
      }
      this.name = name
      await this.saveProfile({ ...this.profile, name })
      this._enterRoom(invite)
      return
    }

    if (message.type === 'add-message') {
      if (this.state !== 'room') return
      const text = String(message.text || '')
      if (!text.trim()) return
      await this.room.addMessage(text, { name: this.name, at: Date.now() })
    }
  }

  async _enterRoom(invite) {
    if (!this.name) this.name = `User ${Date.now()}`
    this._setState(invite ? 'joining' : 'creating')

    const room = new ChatRoom(this.store, this.swarm, invite)
    room.on('update', () => this.debounceMessages())
    this.room = room

    try {
      await room.ready()
    } catch (err) {
      this.room = null
      await room.close().catch(() => {})
      this._setState('lobby', 'Could not open the room: ' + err.message)
      return
    }

    this.invite = await room.getInvite()
    this._setState('room')
    await this.debounceMessages()

    // Read by tests through the renderer console (scratch/tools/pkg-pair.mjs).
    console.log(`Storage: ${this.storage}`)
    console.log(`Name: ${this.name}`)
    console.log(`Invite: ${this.invite}`)
  }

  _setState(state, error = null) {
    this.state = state
    this.error = error
    this._sendState()
  }

  _sendState() {
    this._send({
      type: 'state',
      state: this.state,
      name: this.name,
      invite: this.state === 'room' ? this.invite : null,
      error: this.error
    })
  }

  _send(message) {
    this.pipe.write(JSON.stringify(message))
  }

  _peers(delta) {
    this.peers += delta
    this._send({ type: 'peers', count: this.peers })
  }

  async _messages() {
    if (this.state !== 'room') return
    const messages = await this.room.getMessages()
    messages.sort((a, b) => a.info.at - b.info.at)
    this._send({ type: 'messages', messages })
  }
}

// A blind-pairing invite is z32 text that decodes to bytes; anything else is a typo.
function isInvite(text) {
  if (!/^[a-km-uw-z13-9]+$/.test(text)) return false
  try {
    return z32.decode(text).byteLength > 0
  } catch {
    return false
  }
}

module.exports = WorkerTask
