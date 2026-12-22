// Integration test for the chat worker's core, under Node with a local DHT testnet:
// create → invite → join → message → offline append (queued) → reconnect → delivered,
// plus member-record authentication and presence (online/away/offline).
// Run: npm test
const test = require('brittle')
const os = require('os')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const Corestore = require('corestore')
const Hyperswarm = require('hyperswarm')
const createTestnet = require('hyperdht/testnet')

const ChatRoom = require('../workers/chat-room')
const { Delivery, heldByPeers } = require('../workers/delivery')
const Presence = require('../workers/presence')

async function until(fn, ms, label) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    if (await fn()) return Date.now() - start
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('timed out: ' + label)
}

async function peer(t, testnet, name) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), `knothole-${name}-`))
  const store = new Corestore(dir)
  await store.ready()
  const swarm = new Hyperswarm({
    bootstrap: testnet.bootstrap,
    keyPair: await store.createKeyPair('knothole-swarm')
  })
  const presence = new Presence({ pingMs: 500 })
  swarm.on('connection', (conn) => {
    store.replicate(conn)
    presence.attach(conn)
  })
  t.teardown(
    async () => {
      presence.destroy()
      await swarm.destroy()
      await store.close()
      await fs.promises.rm(dir, { recursive: true, force: true })
    },
    { order: 1 }
  )
  return { store, swarm, presence }
}

test('create, join, chat, queue offline, deliver on reconnect', async (t) => {
  const testnet = await createTestnet(3, { teardown: t.teardown })
  const a = await peer(t, testnet, 'a')
  const b = await peer(t, testnet, 'b')

  // --- create and join -------------------------------------------------------------
  const roomA = new ChatRoom(a.store, a.swarm, null)
  t.teardown(() => roomA.close(), { order: 0 })
  await roomA.ready()
  await roomA.setRoomName('Test room')
  const invite = await roomA.getInvite()
  t.ok(invite.length > 0, 'creator has an invite')

  const roomB = new ChatRoom(b.store, b.swarm, invite)
  t.teardown(() => roomB.close(), { order: 0 })
  await roomB.ready()
  t.ok(roomB.base.writable, 'joiner paired and became a writer')
  await until(async () => (await roomB.getRoomName()) === 'Test room', 20000, 'room name')
  t.pass('room name replicated to the joiner')

  // --- member records: self-written only ---------------------------------------------
  await roomA.setMember({
    swarmKey: a.swarm.keyPair.publicKey,
    name: 'A',
    sticker: 'star',
    color: null
  })
  await roomB.setMember({
    swarmKey: b.swarm.keyPair.publicKey,
    name: 'B',
    sticker: null,
    color: null
  })
  await until(async () => (await roomA.getMembers()).length === 2, 20000, 'both member records')
  // A tries to write a record claiming to be B.
  await roomA.base.append(
    require('../spec/dispatch').encode('@knothole/set-member', {
      writerKey: roomB.base.local.key,
      swarmKey: a.swarm.keyPair.publicKey,
      name: 'not B'
    })
  )
  await roomA.base.update()
  const bAsSeenByA = (await roomA.getMembers()).find((m) =>
    b4a.equals(m.writerKey, roomB.base.local.key)
  )
  t.is(bAsSeenByA.name, 'B', 'a record naming another writer is ignored')

  // --- chat and delivery ---------------------------------------------------------------
  const delivery = new Delivery()
  const sentAt = Date.now()
  const first = await roomA.addMessage('hello', { name: 'A', at: sentAt })
  delivery.track(first.id, first.seq, sentAt)
  t.is(delivery.status(first.id).state, 'queued', 'new message starts queued')
  await until(
    async () => (await roomB.getMessages()).some((m) => m.text === 'hello'),
    20000,
    'B gets hello'
  )
  await until(() => delivery.update(heldByPeers(roomA.localCore)) > 0, 20000, 'hello delivered')
  const s1 = delivery.status(first.id)
  t.is(s1.state, 'sent', 'sent once a peer holds it')
  t.ok(s1.ms >= 0, `delivery time measured (${s1.ms} ms)`)

  // --- presence --------------------------------------------------------------------------
  const bKey = b4a.toString(b.swarm.keyPair.publicKey, 'hex')
  const aKey = b4a.toString(a.swarm.keyPair.publicKey, 'hex')
  await until(() => a.presence.stateOf(bKey) === 'online', 10000, 'B online for A')
  b.presence.setState('away')
  await until(() => a.presence.stateOf(bKey) === 'away', 10000, 'B away for A')
  t.pass('away propagates')
  b.presence.setState('online')

  // --- A goes offline, writes, comes back -----------------------------------------------
  await a.swarm.suspend()
  await until(() => b.presence.stateOf(aKey) === 'offline', 10000, 'A offline for B')
  t.ok(b.presence.lastSeenOf(aKey) > 0, 'last seen recorded')

  const offlineAt = Date.now()
  const queued = await roomA.addMessage('while offline', { name: 'A', at: offlineAt })
  delivery.track(queued.id, queued.seq, offlineAt)
  await new Promise((r) => setTimeout(r, 1000))
  delivery.update(heldByPeers(roomA.localCore))
  t.is(delivery.status(queued.id).state, 'queued', 'still queued while offline')
  t.is(delivery.queued, 1, 'one message waiting')

  await a.swarm.resume()
  const back = await until(
    () => delivery.update(heldByPeers(roomA.localCore)) > 0,
    60000,
    'queued delivered'
  )
  const s2 = delivery.status(queued.id)
  t.is(s2.state, 'sent', `queued message sent after reconnect (${back} ms after resume)`)
  t.ok(s2.ms >= 1000, `its delivery time includes the wait (${s2.ms} ms)`)
  await until(
    async () => (await roomB.getMessages()).some((m) => m.text === 'while offline'),
    20000,
    'B gets the queued message'
  )
  t.pass('the other side received the queued message')

  // --- restart-proof records -------------------------------------------------------------
  const restored = new Delivery({ records: delivery.toJSON() })
  t.is(restored.status(queued.id).state, 'sent', 'records survive a reload')
  t.is(restored.queued, 0, 'nothing shows as queued after a reload')
})

test('heartbeat drops a connection whose pongs stop', async (t) => {
  const testnet = await createTestnet(3, { teardown: t.teardown })
  const a = await peer(t, testnet, 'hb-a')
  const b = await peer(t, testnet, 'hb-b')
  const topic = b4a.alloc(32, 7)
  a.swarm.join(topic)
  b.swarm.join(topic)
  const aKey = b4a.toString(a.swarm.keyPair.publicKey, 'hex')
  const bKey = b4a.toString(b.swarm.keyPair.publicKey, 'hex')
  await until(
    () => a.presence.stateOf(bKey) === 'online' && b.presence.stateOf(aKey) === 'online',
    20000,
    'connected both ways'
  )

  // B stops answering pings without closing anything, like a machine that went to sleep.
  // Muting B's sender (not just its current connections) also covers a connection that
  // Hyperswarm opens or swaps in later, which would otherwise keep answering.
  b.presence._send = () => {}

  const ms = await until(() => a.presence.heartbeatDrops > 0, 10000, 'heartbeat drop')
  t.pass(`A dropped the silent connection after ${ms} ms (ping every 500 ms in this test)`)
})

test('history past 100 messages comes back whole, oldest first', async (t) => {
  const testnet = await createTestnet(3, { teardown: t.teardown })
  const a = await peer(t, testnet, 'h')
  const room = new ChatRoom(a.store, a.swarm, null)
  t.teardown(() => room.close(), { order: 0 })
  await room.ready()

  // Appended in shuffled time order, so neither append order nor the random ids match time.
  const base = Date.now()
  const times = Array.from({ length: 130 }, (_, i) => base + i * 1000)
  for (let i = times.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[times[i], times[j]] = [times[j], times[i]]
  }
  for (const at of times) await room.addMessage(String(at), { name: 'A', at })
  await room.base.update()

  const messages = await room.getMessages()
  t.is(messages.length, 130, 'all 130 messages loaded')
  const ats = messages.map((m) => m.info.at)
  t.ok(
    ats.every((at, i) => i === 0 || ats[i - 1] <= at),
    'oldest first'
  )
  t.is(ats[ats.length - 1], base + 129 * 1000, 'the newest message is last')
})
