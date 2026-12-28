export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { url, mode } = req.body || {};
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Valid URL is required.' });
  }

  const extractorUrl = process.env.MEDIA_EXTRACTOR_URL;
  const extractorKey = process.env.MEDIA_EXTRACTOR_KEY;

  if (!extractorUrl) {
    return res.status(501).json({
      error: 'MEDIA_EXTRACTOR_URL is not configured in Vercel Environment Variables.'
    });
  }

  try {
    const upstream = await fetch(extractorUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(extractorKey ? { Authorization: `Bearer ${extractorKey}` } : {})
      },
      body: JSON.stringify({ url, mode: mode || 'video' })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(502).json({ error: data.error || 'Upstream extractor failed.' });
    }

    return res.status(200).json({
      title: data.title || '',
      caption: data.caption || '',
      thumbnail: data.thumbnail || '',
      hdUrl: data.hdUrl || data.videoUrl || '',
      watermarkUrl: data.watermarkUrl || '',
      audioUrl: data.audioUrl || '',
      images: Array.isArray(data.images) ? data.images : []
    });
  } catch {
    return res.status(500).json({ error: 'Failed to reach media extractor.' });
  }
}
