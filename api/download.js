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
  const rapidApiHost = process.env.RAPIDAPI_HOST;

  if (!extractorUrl) {
    return res.status(501).json({
      error: 'MEDIA_EXTRACTOR_URL is not configured in Vercel Environment Variables.'
    });
  }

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
      body: JSON.stringify({ url, mode: mode || 'video' })
    });

    const raw = await upstream.json().catch(() => ({}));
    if (!upstream.ok || raw.error) {
      return res.status(502).json({
        error: raw.error || raw.message || 'Upstream extractor failed.'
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
  } catch {
    return res.status(500).json({ error: 'Failed to reach media extractor.' });
  }
}
