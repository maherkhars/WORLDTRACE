
// WorldTrace - News API
// Fetches GDELT news and groups articles by source country.
// Includes request deduplication, caching and fallback.

const C = {
  'United States':[38.9,-77],'United Kingdom':[51.5,-0.1],'Canada':[45.4,-75.7],'Australia':[-35.3,149.1],'New Zealand':[-41.3,174.8],
  'Ireland':[53.3,-6.3],'India':[28.6,77.2],'Pakistan':[33.7,73],'Bangladesh':[23.8,90.4],'Sri Lanka':[6.9,79.9],'Nepal':[27.7,85.3],
  'China':[39.9,116.4],'Hong Kong':[22.3,114.2],'Taiwan':[25,121.5],'Japan':[35.7,139.7],'South Korea':[37.6,127],'Singapore':[1.35,103.8],
  'Malaysia':[3.1,101.7],'Indonesia':[-6.2,106.8],'Philippines':[14.6,121],'Thailand':[13.8,100.5],'Vietnam':[21,105.9],
  'Russia':[55.8,37.6],'Ukraine':[50.5,30.5],'Belarus':[53.9,27.6],'Kazakhstan':[51.2,71.4],'Turkey':[39.9,32.9],
  'Germany':[52.5,13.4],'France':[48.9,2.4],'Italy':[41.9,12.5],'Spain':[40.4,-3.7],'Portugal':[38.7,-9.1],'Netherlands':[52.4,4.9],
  'Belgium':[50.8,4.4],'Switzerland':[46.9,7.4],'Austria':[48.2,16.4],'Sweden':[59.3,18.1],'Norway':[59.9,10.8],'Denmark':[55.7,12.6],
  'Finland':[60.2,24.9],'Poland':[52.2,21],'Czech Republic':[50.1,14.4],'Hungary':[47.5,19.1],'Romania':[44.4,26.1],'Greece':[38,23.7],
  'Serbia':[44.8,20.5],'Croatia':[45.8,16],'Bulgaria':[42.7,23.3],
  'Iraq':[33.3,44.4],'Iran':[35.7,51.4],'Israel':[31.8,35.2],'Palestine':[31.9,35.2],'Jordan':[31.9,35.9],'Lebanon':[33.9,35.5],'Syria':[33.5,36.3],
  'Saudi Arabia':[24.7,46.7],'United Arab Emirates':[24.5,54.4],'Qatar':[25.3,51.5],'Kuwait':[29.4,48],'Bahrain':[26.2,50.6],'Oman':[23.6,58.4],
  'Yemen':[15.4,44.2],'Egypt':[30,31.2],'Libya':[32.9,13.2],'Tunisia':[36.8,10.2],'Algeria':[36.8,3.1],'Morocco':[34,-6.8],'Sudan':[15.6,32.5],
  'Nigeria':[9.1,7.5],'Ghana':[5.6,-0.2],'Kenya':[-1.3,36.8],'Ethiopia':[9,38.7],'Uganda':[0.3,32.6],'Tanzania':[-6.8,39.3],
  'South Africa':[-25.7,28.2],'Zimbabwe':[-17.8,31],'Afghanistan':[34.5,69.2],
  'Brazil':[-15.8,-47.9],'Argentina':[-34.6,-58.4],'Chile':[-33.4,-70.7],'Colombia':[4.7,-74.1],'Peru':[-12,-77],'Venezuela':[10.5,-66.9],
  'Mexico':[19.4,-99.1],'Cuba':[23.1,-82.4]
};

const ts = s => {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s || '');
  return m
    ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])
    : 0;
};

// Cache is kept in memory while the serverless instance remains warm.
const memoryCache = new Map();
const inFlight = new Map();

const CACHE_TTL = 10 * 60 * 1000;

async function fetchNews(span) {
  const q = '(war OR conflict OR election OR economy OR protest OR climate OR technology OR energy) sourcelang:english';

  const url =
    'https://api.gdeltproject.org/api/v2/doc/doc?query=' +
    encodeURIComponent(q) +
    '&mode=artlist&maxrecords=250&format=json&sort=datedesc&timespan=' +
    span;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const r = await fetch(url, { signal: controller.signal });

    if (!r.ok) {
      throw new Error('GDELT status ' + r.status);
    }

    const raw = await r.text();
    let d;

    try {
      d = JSON.parse(raw);
    } catch {
      throw new Error('GDELT returned non-JSON');
    }

    const by = {};

    (d.articles || []).forEach(a => {
      const coords = C[a.sourcecountry];
      if (!coords) return;

      const country = a.sourcecountry;

      const g = by[country] || (by[country] = {
        country,
        lat: coords[0],
        lon: coords[1],
        n: 0,
        items: []
      });

      g.n++;

      if (g.items.length < 5) {
        g.items.push({
          title: a.title,
          url: a.url,
          domain: a.domain,
          time: ts(a.seendate)
        });
      }
    });

    return { hubs: Object.values(by) };

  } finally {
    clearTimeout(timeout);
  }
}

module.exports = async (req, res) => {
  const span = req.query && req.query.range === 'week'
    ? '7d'
    : '24h';

  const cacheKey = span;
  const cached = memoryCache.get(cacheKey);

  res.setHeader(
    'Cache-Control',
    's-maxage=600, stale-while-revalidate=1200'
  );

  // Return fresh cached data without contacting GDELT.
  if (cached && Date.now() - cached.time < CACHE_TTL) {
    res.setHeader('X-News-Source', 'memory-cache');
    return res.status(200).json(cached.data);
  }

  try {
    // Reuse an existing request if another request is already running.
    let request = inFlight.get(cacheKey);

    if (!request) {
      request = fetchNews(span).then(data => {
        memoryCache.set(cacheKey, {
          data,
          time: Date.now()
        });
        return data;
      });

      inFlight.set(cacheKey, request);
    }

    const data = await request;

    res.setHeader('X-News-Source', 'gdelt');
    return res.status(200).json(data);

  } catch (e) {
    console.error('WorldTrace news error:', e);

    // If GDELT fails, return the last successful result if available.
    if (cached && cached.data) {
      res.setHeader('X-News-Source', 'stale-cache');

      return res.status(200).json({
        ...cached.data,
        cached: true,
        cachedAt: new Date(cached.time).toISOString()
      });
    }

    res.setHeader('Retry-After', '600');

    return res.status(503).json({
      error: String(e.message || e),
      hubs: []
    });

  } finally {
    inFlight.delete(cacheKey);
  }
};
