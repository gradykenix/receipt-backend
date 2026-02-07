const express = require('express')
const cors = require('cors')
const app = express()

app.use(cors())
app.use(express.json({ limit: '10mb' }))

const ANTHROPIC_API_KEY = process.env.CLAUDE_KEY

app.get('/health', (req, res) => {
  res.json({
    keyLoaded: !!ANTHROPIC_API_KEY,
    keyPrefix: ANTHROPIC_API_KEY ? ANTHROPIC_API_KEY.substring(0, 10) + '...' : 'NOT SET'
  })
})

app.post('/parse', async (req, res) => {
  const { ocrText, store, date } = req.body

  if (!ocrText) {
    return res.status(400).json({ error: 'No OCR text provided' })
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        messages: [
          {
            role: 'user',
            content: `Parse this grocery receipt OCR text into structured JSON. The text comes from multiple photo segments of the SAME receipt, so there may be overlapping lines between segments — deduplicate them.

The store is: ${store || 'unknown'}
The date is: ${date || 'unknown'}

Return ONLY valid JSON with this exact structure, no markdown fences, no explanation:
{
  "store": "${store || 'unknown'}",
  "date": "${date || 'unknown'}",
  "items": [
    {
      "name": "corrected item name, lowercase, human readable",
      "quantity": 1,
      "unitPrice": 1.99,
      "totalPrice": 1.99,
      "category": "produce|dairy|meat|bakery|snacks|beverages|deli|frozen|pantry|other"
    }
  ]
}

Rules:
- Fix obvious OCR errors in item names
- If a line like "2 @ $1.29" follows an item, that item has quantity 2 and unit price $1.29
- Expand abbreviations naturally
- Assign a category to each item
- Omit non-item lines (store info, subtotals, tax, totals, payment info)
- Deduplicate items that appear in multiple segments
- Keep the JSON compact — short item names

Receipt text:
${ocrText}`
          }
        ]
      })
    })

    const data = await response.json()

    if (data.error) {
      return res.status(500).json({ error: data.error.message })
    }

    const text = data.content[0].text
    const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()

    try {
      const parsed = JSON.parse(clean)
      res.json(parsed)
    } catch (e) {
      const lastComplete = clean.lastIndexOf('},')
      if (lastComplete > 0) {
        const salvaged = clean.substring(0, lastComplete + 1) + ']}'
        res.json(JSON.parse(salvaged))
      } else {
        res.status(500).json({ error: 'Could not parse AI response' })
      }
    }
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

const PORT = process.env.PORT || 3001
app.listen(PORT, () => console.log(`Server running on port ${PORT}`))