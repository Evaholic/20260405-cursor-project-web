import './style.css'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const appEl = document.getElementById('app')

let chatHistory = []

function escapeHtml(s) {
  const div = document.createElement('div')
  div.textContent = s
  return div.innerHTML
}

function renderLogin() {
  chatHistory = []
  appEl.innerHTML = `
    <div class="screen">
      <h1 class="title">老板回复助手</h1>
      <p class="subtitle">使用 Google 登录后开始对话</p>
      ${
        !CLIENT_ID
          ? '<p class="warn">请在项目根目录 .env 中配置 VITE_GOOGLE_CLIENT_ID</p>'
          : ''
      }
      <div id="google-signin" class="signin-wrap"></div>
    </div>
  `
  if (!CLIENT_ID) return

  const tryInit = () => {
    if (!window.google?.accounts?.id) return false
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: onGoogleCredential,
    })
    window.google.accounts.id.renderButton(
      document.getElementById('google-signin'),
      {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
        locale: 'zh_CN',
      },
    )
    return true
  }

  if (!tryInit()) {
    const t = setInterval(() => {
      if (tryInit()) clearInterval(t)
    }, 80)
    setTimeout(() => clearInterval(t), 8000)
  }
}

function onGoogleCredential(response) {
  if (!response?.credential) return
  sessionStorage.setItem('gsi_credential', response.credential)
  try {
    let b64 = response.credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    while (b64.length % 4) b64 += '='
    const payload = JSON.parse(atob(b64))
    sessionStorage.setItem('user_name', payload.name || '')
    sessionStorage.setItem('user_email', payload.email || '')
  } catch {
    sessionStorage.setItem('user_name', '')
    sessionStorage.setItem('user_email', '')
  }
  renderChat()
}

function renderChat() {
  const name =
    sessionStorage.getItem('user_name') ||
    sessionStorage.getItem('user_email') ||
    '已登录'

  appEl.innerHTML = `
    <div class="chat-layout">
      <header class="chat-header">
        <span class="brand">老板回复助手</span>
        <span class="user" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
        <button type="button" class="btn-text" id="logout">退出</button>
      </header>
      <div class="controls">
        <label class="polite-label">
          礼貌程度 <strong id="polite-val">5</strong> / 10
          <input type="range" id="polite" min="0" max="10" value="5" />
        </label>
      </div>
      <div id="messages" class="messages" aria-live="polite"></div>
      <form class="composer" id="chat-form">
        <textarea id="input" rows="3" placeholder="描述情境或老板的消息…" autocomplete="off"></textarea>
        <button type="submit" class="btn-send" id="send-btn">发送</button>
      </form>
    </div>
  `

  const polite = document.getElementById('polite')
  const politeVal = document.getElementById('polite-val')
  polite.addEventListener('input', () => {
    politeVal.textContent = polite.value
  })

  document.getElementById('logout').addEventListener('click', () => {
    sessionStorage.clear()
    if (window.google?.accounts?.id?.disableAutoSelect) {
      window.google.accounts.id.disableAutoSelect()
    }
    renderLogin()
  })

  document.getElementById('chat-form').addEventListener('submit', onSubmit)
}

function appendMessage(role, htmlOrText, asHtml = false) {
  const box = document.getElementById('messages')
  const wrap = document.createElement('div')
  wrap.className = `msg msg-${role}`
  const bubble = document.createElement('div')
  bubble.className = 'bubble'
  if (asHtml) bubble.innerHTML = htmlOrText
  else bubble.textContent = htmlOrText
  wrap.appendChild(bubble)
  box.appendChild(wrap)
  box.scrollTop = box.scrollHeight
  return bubble
}

async function onSubmit(e) {
  e.preventDefault()
  const input = document.getElementById('input')
  const sendBtn = document.getElementById('send-btn')
  const text = input.value.trim()
  if (!text) return

  const politeness = Number(document.getElementById('polite').value)
  input.value = ''
  appendMessage('user', text)
  chatHistory.push({ role: 'user', content: text })

  const loadingBubble = appendMessage('assistant', '…')
  sendBtn.disabled = true

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: chatHistory, politeness }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || '请求失败')

    const content = data.content || ''
    loadingBubble.textContent = content
    chatHistory.push({ role: 'assistant', content })
  } catch (err) {
    loadingBubble.textContent = `出错：${err.message}`
    chatHistory.pop()
  } finally {
    sendBtn.disabled = false
    input.focus()
  }
}

function boot() {
  if (sessionStorage.getItem('gsi_credential')) renderChat()
  else renderLogin()
}

boot()
