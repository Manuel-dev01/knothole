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

bridge.startWorker(workers.chat)
bridge.onWorkerIPC(workers.chat, (data) => {
  let message
  try {
    message = JSON.parse(decoder.decode(data))
  } catch {
    return
  }
  if (message.type === 'messages') renderMessages(message.messages)
  else if (message.type === 'peers') renderPeers(message.count)
  else if (message.type === 'invite') {
    invite = message.invite
    inviteEl.textContent = invite
    copyEl.disabled = false
  }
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
