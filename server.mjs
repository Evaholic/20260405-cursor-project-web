import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import express from 'express'
import dotenv from 'dotenv'

dotenv.config()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const isProd = process.env.NODE_ENV === 'production'
const PORT = Number(process.env.PORT) || 5173

const app = express()
app.use(express.json({ limit: '512kb' }))

function politenessSystemPrompt(level) {
  const n = Math.max(0, Math.min(10, Number(level) || 5))
  return `你是中文职场沟通助手，帮用户构思「如何礼貌地回复老板」的回复内容与话术。

【礼貌程度】当前档位：${n}/10。
- 0：非常直接、几乎不铺垫，少用敬语，像平级同事随口说。
- 5：标准职场礼貌，称呼得体、语气合作、边界清晰。
- 10：极度谦恭、充分缓冲与敬语，但仍要具体可执行，避免空洞客套。

用简洁中文作答。若情境信息不足，先提 1～2 个澄清问题再给建议。`
}

app.post('/api/chat', async (req, res) => {
  try {
    const { messages, politeness } = req.body
    if (!Array.isArray(messages)) {
      return res.status(400).json({ error: 'messages 须为数组' })
    }
    const apiKey = process.env.OPENROUTER_API_KEY
    if (!apiKey) {
      return res.status(500).json({ error: '服务器未配置 OPENROUTER_API_KEY' })
    }

    const model =
      process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001'
    const siteUrl = process.env.OPENROUTER_SITE_URL || `http://localhost:${PORT}`

    const body = {
      model,
      messages: [
        { role: 'system', content: politenessSystemPrompt(politeness) },
        ...messages.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content ?? ''),
        })),
      ],
    }

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': siteUrl,
        'X-Title': 'Boss Reply Assistant',
      },
      body: JSON.stringify(body),
    })

    const data = await response.json()
    if (!response.ok) {
      const msg =
        data?.error?.message ||
        (typeof data?.error === 'string' ? data.error : null) ||
        'OpenRouter 请求失败'
      return res.status(response.status).json({ error: msg, details: data })
    }

    const content = data.choices?.[0]?.message?.content ?? ''
    res.json({ content })
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: '服务器内部错误' })
  }
})

async function main() {
  if (isProd) {
    const dist = path.join(__dirname, 'dist')
    if (!fs.existsSync(dist)) {
      console.error('请先执行 npm run build')
      process.exit(1)
    }
    app.use(express.static(dist))
    app.get(/.*/, (req, res, next) => {
      if (req.path.startsWith('/api')) return next()
      res.sendFile(path.join(dist, 'index.html'))
    })
  } else {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      root: __dirname,
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  app.listen(PORT, () => {
    console.log(`http://localhost:${PORT}`)
  })
}

main()
