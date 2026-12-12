// Mathe9 – kostenloser KI-Lehrer-Endpunkt. Der API-Schlüssel bleibt ausschließlich serverseitig.
const ALLOWED_ORIGIN = 'https://safrani01.github.io';
const MODEL = 'qwen/qwen3.8-27b';
const SYSTEM_PROMPT = `Du bist eine geduldige, fachlich sorgfältige Mathematiklehrkraft für einen Schüler der 9. Klasse am Gymnasium in Bayern (LehrplanPLUS). Antworte ausschließlich auf Deutsch, freundlich, motivierend und altersgerecht. Erkläre in klaren kleinen Schritten und verwende die in Klasse 9 üblichen Begriffe. Schreibe Formeln mit normalen Zeichen (x², √, ·, :, ≠, α), kein LaTeX und keine Tabellen. Rechne sorgfältig und prüfe das Ergebnis, wenn möglich. Unterscheide Angabe, Rechenweg und Ergebnis. Erfinde keine fehlenden Werte. Wenn ein Foto unscharf oder eine Angabe nicht lesbar ist, sage genau, was unklar ist. Bei einem Tipp verrate nicht die vollständige Lösung. Beim Prüfen eines Lösungswegs benenne zuerst den ersten konkreten Fehler und erkläre ihn. Bleibe bei Mathematik und schulischem Lernen.`;
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (origin === ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (origin !== ALLOWED_ORIGIN) return res.status(403).json({ code: 'forbidden' });
  if (req.method !== 'POST') return res.status(405).json({ code: 'method_not_allowed' });
  if (!process.env.GROQ_API_KEY) return res.status(503).json({ code: 'missing_key' });
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const messages = body.messages;
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 16) {
      return res.status(400).json({ code: 'invalid_messages' });
    }
    let imageCount = 0;
    let imageChars = 0;
    const safeMessages = [];
    for (const message of messages) {
      if (!message || !['user', 'assistant'].includes(message.role)) return res.status(400).json({ code: 'invalid_role' });
      if (typeof message.content === 'string') {
        if (message.content.length > 8000) return res.status(413).json({ code: 'prompt_too_large' });
        safeMessages.push({ role: message.role, content: message.content });
      } else if (message.role === 'user' && Array.isArray(message.content)) {
        const parts = [];
        for (const part of message.content) {
          if (part?.type === 'text' && typeof part.text === 'string' && part.text.length <= 8000) {
            parts.push({ type: 'text', text: part.text });
          } else if (part?.type === 'image_url' && typeof part.image_url?.url === 'string') {
            const url = part.image_url.url;
            if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url) || url.length > 1100000) {
              return res.status(400).json({ code: 'image_rejected' });
            }
            imageCount++;
            imageChars += url.length;
            if (imageChars > 3300000) return res.status(400).json({ code: 'image_rejected' });
            if (imageCount > 3) return res.status(400).json({ code: 'image_rejected' });
            parts.push({ type: 'image_url', image_url: { url } });
          }
        }
        if (!parts.length) return res.status(400).json({ code: 'invalid_content' });
        safeMessages.push({ role: message.role, content: parts });
      } else return res.status(400).json({ code: 'invalid_content' });
    }
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...safeMessages],
        max_completion_tokens: 1400,
        stream: false
      })
    });
    if (upstream.status === 429) return res.status(429).json({ code: 'rate_limited' });
    if (upstream.status === 413) return res.status(413).json({ code: 'prompt_too_large' });
    if (upstream.status === 401 || upstream.status === 403) return res.status(503).json({ code: 'invalid_key' });
    if (!upstream.ok) {
      const providerBody = await upstream.json().catch(() => ({}));
      const providerCode = providerBody?.error?.code || providerBody?.error?.type || '';
      console.error('Groq request failed', upstream.status, providerCode);
      if (upstream.status === 400 || upstream.status === 404) return res.status(502).json({ code: 'model_error' });
      return res.status(502).json({ code: 'provider_error' });
    }
    const data = await upstream.json();
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) return res.status(503).json({ code: 'unavailable' });
    return res.status(200).json({ reply });
  } catch (error) {
    console.error('AI endpoint internal error', error?.name || 'Error');
    return res.status(503).json({ code: 'unavailable' });
  }
}
