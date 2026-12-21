// Plain renderer for Phase 3. Phase 4 replaces it with React + TypeScript.
// Peer text is untrusted: it only ever reaches the DOM through textContent.
const bridge = window.bridge
const decoder = new TextDecoder('utf-8')

const workers = {
  main: '/workers/main.js', // OTA updater
  chat: '/workers/chat.js' // chat room
}

const versionEl = document.getElementById('v')
const updateBtn = document.getElementById('update-btn')
const peersEl = document.getElementById('peers')
const inviteEl = document.getElementById('invite')
const copyEl = document.getElementById('copy-invite')
const messagesEl = document.getElementById('messages')
const emptyEl = document.getElementById('empty')
const formEl = document.getElementById('composer')
const inputEl = document.getElementById('input')
const sendEl = document.getElementById('send')

versionEl.textContent = 'v' + bridge.pkg().version

// --- updates (unchanged template flow) ---------------------------------------
function showUpdateReady() {
  versionEl.textContent = 'Update ready!'
  updateBtn.style.display = 'inline-block'
  updateBtn.onclick = async () => {
    updateBtn.disabled = true
    updateBtn.textContent = 'Updating...'
    try {
      await bridge.applyUpdate()
      await bridge.appAfterUpdate()
    } catch (err) {
      versionEl.textContent = 'Update failed: ' + err.message
      updateBtn.style.display = 'none'
    }
  }
}

bridge.startWorker(workers.main)
bridge.onWorkerIPC(workers.main, (data) => {
  const message = decoder.decode(data)
  console.log('worker ipc', '[', workers.main, ']:', message)
  if (message === 'updating') versionEl.textContent = 'UPDATING...'
  else if (message === 'updated') showUpdateReady()
})
bridge.onWorkerStderr(workers.main, (data) => {
  console.error('worker stderr', '[', workers.main, ']:', decoder.decode(data))
})

// --- chat ----------------------------------------------------------------------
let invite = null

function renderMessages(messages) {
  for (const node of [...messagesEl.children]) {
    if (node !== emptyEl) node.remove()
  }
  emptyEl.style.display = messages.length === 0 ? '' : 'none'

  for (const message of messages) {
    const item = document.createElement('div')
    item.className = 'message'

    const meta = document.createElement('div')
    meta.className = 'muted'
    const at = new Date(message.info?.at)
    meta.textContent =
      (message.info?.name ?? 'unknown') + ' · ' + (isNaN(at) ? '' : at.toLocaleTimeString())

    const text = document.createElement('p')
    text.textContent = message.text

    item.append(meta, text)
    messagesEl.append(item)
  }
  messagesEl.scrollTop = messagesEl.scrollHeight
}

function renderPeers(count) {
  peersEl.textContent = count + (count === 1 ? ' peer' : ' peers')
}

inputEl.addEventListener('input', () => {
  sendEl.disabled = inputEl.value.trim() === ''
})

formEl.addEventListener('submit', (event) => {
  event.preventDefault()
  const text = inputEl.value.trim()
  if (!text) return
  bridge.writeWorkerIPC(workers.chat, JSON.stringify({ type: 'add-message', text }))
  inputEl.value = ''
  sendEl.disabled = true
})

copyEl.addEventListener('click', async () => {
  if (!invite) return
  await bridge.writeClipboard(invite)
  copyEl.textContent = 'Copied!'
  setTimeout(() => (copyEl.textContent = 'Copy invite'), 1500)
})

// --- lobby: create or join a room ---------------------------------------------
const views = ['starting', 'lobby', 'busy', 'room'].map((id) => document.getElementById(id))
const nameEl = document.getElementById('name')
const joinInviteEl = document.getElementById('join-invite')
const createBtn = document.getElementById('create-room')
const joinBtn = document.getElementById('join-room')
const lobbyErrorEl = document.getElementById('lobby-error')
const busyTitleEl = document.getElementById('busy-title')
const busyTextEl = document.getElementById('busy-text')
const roomToolsEl = document.getElementById('room-tools')

function show(id) {
  for (const view of views) view.hidden = view.id !== id
}

function lobbyCommand(type) {
  const name = nameEl.value.trim()
  if (!name) {
    lobbyErrorEl.textContent = 'Enter your name first.'
    nameEl.focus()
    return
  }
  const message = { type, name }
  if (type === 'join-room') {
    message.invite = joinInviteEl.value.trim()
    if (!message.invite) {
      lobbyErrorEl.textContent = 'Paste the invite you were sent.'
      joinInviteEl.focus()
      return
    }
  }
  lobbyErrorEl.textContent = ''
  createBtn.disabled = joinBtn.disabled = true
  bridge.writeWorkerIPC(workers.chat, JSON.stringify(message))
}

createBtn.addEventListener('click', () => lobbyCommand('create-room'))
joinBtn.addEventListener('click', () => lobbyCommand('join-room'))
joinInviteEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') lobbyCommand('join-room')
})

function renderState(message) {
  if (message.state === 'lobby') {
    show('lobby')
    createBtn.disabled = joinBtn.disabled = false
    if (message.name && !nameEl.value) nameEl.value = message.name
    lobbyErrorEl.textContent = message.error || ''
    roomToolsEl.hidden = true
  } else if (message.state === 'creating') {
    show('busy')
    busyTitleEl.textContent = 'Creating your room…'
    busyTextEl.textContent = ''
  } else if (message.state === 'joining') {
    show('busy')
    busyTitleEl.textContent = 'Joining the room…'
    busyTextEl.textContent =
      'Waiting for someone already in the room to come online and let you in. Keep this window open.'
  } else if (message.state === 'room') {
    show('room')
    invite = message.invite
    inviteEl.textContent = invite
    copyEl.disabled = !invite
    roomToolsEl.hidden = false
    inputEl.focus()
  }
}

bridge.onWorkerIPC(workers.chat, (data) => {
  let message
  try {
    message = JSON.parse(decoder.decode(data))
  } catch {
    return
  }
  if (message.type === 'state') renderState(message)
  else if (message.type === 'messages') renderMessages(message.messages)
  else if (message.type === 'peers') renderPeers(message.count)
})
bridge.startWorker(workers.chat).then(() => {
  // Catch up if the worker already sent its state before this window listened
  // (for example after a reload).
  bridge.writeWorkerIPC(workers.chat, JSON.stringify({ type: 'get-state' }))
})
bridge.onWorkerStdout(workers.chat, (data) => {
  console.log('worker stdout', '[', workers.chat, ']:', decoder.decode(data))
})
bridge.onWorkerStderr(workers.chat, (data) => {
  console.error('worker stderr', '[', workers.chat, ']:', decoder.decode(data))
})
bridge.onWorkerExit(workers.chat, (code) => {
  console.log('chat worker exited with code', code)
  peersEl.textContent = 'chat stopped (exit ' + code + ')'
})
