// Pixabay + Pexels video search. Keep provider keys server-side.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const category = String(req.query.category || 'video');
  if (category !== 'video') return res.status(400).json({ error: 'This provider pair supports video search only.' });
  const q = String(req.query.q || 'Nepal').trim().slice(0, 100);
  if (!q) return res.status(400).json({ error: 'Search keyword is required.' });
  const pixabayKey = process.env.PIXABAY_API_KEY;
  const pexelsKey = process.env.PEXELS_API_KEY;
  if (!pixabayKey || !pexelsKey) return res.status(503).json({ error: 'MEDIA_API_KEYS_MISSING' });
  const enc = encodeURIComponent(q);
  const tasks = [
    fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${enc}&per_page=12&safesearch=true`)
      .then(async r => { if (!r.ok) throw new Error('Pixabay request failed'); const d = await r.json(); return (d.hits || []).map(v => {
        const files = v.videos || {}; const best = files.medium || files.small || files.tiny || files.large || {};
        return { provider: 'Pixabay', title: v.tags || 'Pixabay video', thumbnail: v.userImageURL || '', preview: best.url || '', url: best.url || '', download: best.url || '', mimeType: best.url && best.url.endsWith('.webm') ? 'video/webm' : 'video/mp4', duration: v.duration };
      }).filter(v => v.url); }),
    fetch(`https://api.pexels.com/videos/search?query=${enc}&per_page=12&orientation=landscape`, { headers: { Authorization: pexelsKey } })
      .then(async r => { if (!r.ok) throw new Error('Pexels request failed'); const d = await r.json(); return (d.videos || []).map(v => {
        const files = (v.video_files || []).filter(f => f.link).sort((a,b) => (b.width||0)-(a.width||0));
        const best = files.find(f => (f.width||0) <= 1920) || files[0] || {};
        return { provider: 'Pexels', title: v.url ? 'Pexels stock video' : 'Pexels video', thumbnail: v.image || '', preview: best.link || '', url: best.link || '', download: best.link || '', mimeType: best.file_type || 'video/mp4', duration: v.duration };
      }).filter(v => v.url); })
  ];
  try {
    const settled = await Promise.allSettled(tasks);
    const results = settled.flatMap(s => s.status === 'fulfilled' ? s.value : []);
    if (!results.length && settled.every(s => s.status === 'rejected')) return res.status(502).json({ error: 'Video providers are temporarily unavailable.' });
    return res.status(200).json({ results, sources: ['Pixabay', 'Pexels'] });
  } catch {
    return res.status(502).json({ error: 'Video search failed.' });
  }
}
