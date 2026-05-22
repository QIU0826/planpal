import express from 'express'
import cors from 'cors'
import planRoutes from './routes/plan'
import { getShareData } from './agent/session'
import { initRAG } from './rag/index'

const app = express()
const PORT = 3001

app.use(cors())
app.use(express.json())

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', name: 'PlanPal', version: '1.0.0' })
})

app.use('/api/plan', planRoutes)

// GET /api/share/:token — Retrieve shared plan data (clean URL for sharing)
app.get('/api/share/:token', (req, res) => {
  const data = getShareData(req.params.token)
  if (!data) {
    res.status(404).json({ error: 'Share link not found or expired' })
    return
  }
  res.json(data)
})

app.listen(PORT, async () => {
  console.log(`PlanPal server running on http://localhost:${PORT}`)
  // Initialize RAG async — non-blocking, ready within ~2s
  initRAG().then(() => {
    console.log('[Server] RAG initialized')
  }).catch((err) => {
    console.warn('[Server] RAG init failed (server still functional):', err.message)
  })
})
