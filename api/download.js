export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const { url, mode } = req.body || {};
  if (!url || typeof url !== 'string' || !url.trim()) {
    return res.status(400).json({ error: 'Valid URL is required.' });
  }

  const extractorUrl = (process.env.MEDIA_EXTRACTOR_URL || '').trim();
  const extractorKey = (process.env.MEDIA_EXTRACTOR_KEY || '').trim();
  const rapidApiHost = (process.env.RAPIDAPI_HOST || '').trim();

  if (!extractorUrl) {
    return res.status(501).json({
      error: 'MEDIA_EXTRACTOR_URL is not configured in Vercel Environment Variables.'
    });
  }

  const isAscii = (str) => /^[\x00-\x7F]*$/.test(str);
  if (!isAscii(extractorUrl) || !isAscii(extractorKey) || !isAscii(rapidApiHost)) {
    return res.status(400).json({
      error: 'Vercel Env Vars contain non-ASCII characters (like — or spaces). Re-enter clean key/host/URL.'
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (extractorKey) {
      if (rapidApiHost) {
        headers['x-rapidapi-key'] = extractorKey;
        headers['x-rapidapi-host'] = rapidApiHost;
      } else {
        headers.Authorization = `Bearer ${extractorKey}`;
      }
    }

    const upstream = await fetch(extractorUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ url: url.trim(), mode: mode || 'video' }),
      signal: controller.signal
    });

    const rawText = await upstream.text();
    let raw = {};
    try {
      raw = rawText ? JSON.parse(rawText) : {};
    } catch {
      raw = { message: rawText.slice(0, 200) };
    }

    if (!upstream.ok || raw.error) {
      return res.status(502).json({
        error: raw.error || raw.message || `Upstream HTTP ${upstream.status}`
      });
    }

    const d = raw.data && typeof raw.data === 'object' ? raw.data : raw;
    const medias = Array.isArray(d.medias) ? d.medias : [];

    const hdItem =
      medias.find(m => m.quality === 'hd_no_watermark') ||
      medias.find(m => m.quality === 'no_watermark') ||
      medias.find(m => m.type === 'video' && m.quality !== 'watermark');

    const wmItem = medias.find(m => m.quality === 'watermark');
    const audioItem = medias.find(
      m => m.type === 'audio' || m.extension === 'mp3' || m.quality === 'audio'
    );

    const imageItems = medias
      .filter(m => m.type === 'image')
      .map(m => m.url)
      .filter(Boolean);

    const images =
      imageItems.length > 0
        ? imageItems
        : Array.isArray(d.images)
        ? d.images
        : [];

    const hdUrl =
      hdItem?.url ||
      d.hdUrl ||
      d.hdplay ||
      d.videoUrl ||
      d.play ||
      d.downloadUrl ||
      '';

    const watermarkUrl =
      wmItem?.url ||
      d.watermarkUrl ||
      d.wmplay ||
      d.watermark ||
      '';

    const audioUrl =
      audioItem?.url ||
      d.audioUrl ||
      d.music ||
      d.mp3 ||
      '';

    return res.status(200).json({
      title: d.title || '',
      caption: d.title || d.caption || '',
      thumbnail: d.thumbnail || d.cover || '',
      hdUrl,
      watermarkUrl,
      audioUrl,
      images
    });
  } catch (err) {
    const reason =
      err?.name === 'AbortError'
        ? 'Upstream timeout (20s)'
        : err?.cause?.code || err?.message || 'Fetch failed';
    return res.status(500).json({ error: `Extractor error: ${reason}` });
  } finally {
    clearTimeout(timer);
  }
}
