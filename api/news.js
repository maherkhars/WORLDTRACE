
const C = {
  'United States':[38.9,-77],
  'United Kingdom':[51.5,-0.1],
  'Canada':[45.4,-75.7],
  'Australia':[-35.3,149.1],
  'New Zealand':[-41.3,174.8],
  'Ireland':[53.3,-6.3],
  'India':[28.6,77.2],
  'Pakistan':[33.7,73],
  'Bangladesh':[23.8,90.4],
  'China':[39.9,116.4],
  'Japan':[35.7,139.7],
  'South Korea':[37.6,127],
  'Singapore':[1.35,103.8],
  'Russia':[55.8,37.6],
  'Ukraine':[50.5,30.5],
  'Turkey':[39.9,32.9],
  'Germany':[52.5,13.4],
  'France':[48.9,2.4],
  'Italy':[41.9,12.5],
  'Spain':[40.4,-3.7],
  'Netherlands':[52.4,4.9],
  'Switzerland':[46.9,7.4],
  'Sweden':[59.3,18.1],
  'Norway':[59.9,10.8],
  'Poland':[52.2,21],
  'Iraq':[33.3,44.4],
  'Iran':[35.7,51.4],
  'Israel':[31.8,35.2],
  'Palestine':[31.9,35.2],
  'Jordan':[31.9,35.9],
  'Lebanon':[33.9,35.5],
  'Syria':[33.5,36.3],
  'Saudi Arabia':[24.7,46.7],
  'United Arab Emirates':[24.5,54.4],
  'Egypt':[30,31.2],
  'Libya':[32.9,13.2],
  'Morocco':[34,-6.8],
  'Nigeria':[9.1,7.5],
  'Kenya':[-1.3,36.8],
  'South Africa':[-25.7,28.2],
  'Brazil':[-15.8,-47.9],
  'Argentina':[-34.6,-58.4],
  'Mexico':[19.4,-99.1]
};

const CACHE_TTL = 10 * 60 * 1000;
const memoryCache = new Map();
const inFlight = new Map();

const ts = s => {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s || '');
  return m
    ? Date.UTC(+m[1], m[2]-1, +m[3], +m[4], +m[5], +m[6])
    : 0;
};

function decodeXML(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .trim();
}

function getXMLTag(xml, tag) {
  const safeTag = tag.replace(':', '\\:');
  const re = new RegExp(
    '<' + safeTag + '\\b[^>]*>([\\s\\S]*?)<\\/' + safeTag + '>',
    'i'
  );
  const match = xml.match(re);
  return match ? decodeXML(match[1]) : '';
}

async function fetchGDELT(span) {
  const q =
    '(war OR conflict OR election OR economy OR protest OR climate OR technology OR energy) sourcelang:english';

  const url =
    'https://api.gdeltproject.org/api/v2/doc/doc?query=' +
    encodeURIComponent(q) +
    '&mode=artlist&maxrecords=250&format=json&sort=datedesc&timespan=' +
    span;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const r = await fetch(url, {
      signal: controller.signal
    });

    if (!r.ok) {
      throw new Error('GDELT status ' + r.status);
    }

    const data = await r.json();
    const by = {};

    (data.articles || []).forEach(a => {
      const coords = C[a.sourcecountry];
      if (!coords) return;

      const country = a.sourcecountry;

      const group = by[country] || (by[country] = {
        country,
        lat: coords[0],
        lon: coords[1],
        n: 0,
        items: []
      });

      group.n++;

      if (group.items.length < 5) {
        group.items.push({
          title: a.title,
          url: a.url,
          domain: a.domain,
          time: ts(a.seendate)
        });
      }
    });

    return {
      hubs: Object.values(by),
      source: 'GDELT'
    };

  } finally {
    clearTimeout(timeout);
  }
}

async function fetchDW() {
  const url = 'https://rss.dw.com/rdf/rss-en-all';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const r = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'WorldTrace/1.0'
      }
    });

    if (!r.ok) {
      throw new Error('DW RSS status ' + r.status);
    }

    const xml = await r.text();

    if (!xml.includes('<item')) {
      throw new Error('DW RSS returned no articles');
    }

    const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

    const items = blocks.slice(0, 40).map(block => {
      const title = getXMLTag(block, 'title');
      const link = getXMLTag(block, 'link');

      const date =
        getXMLTag(block, 'dc:date') ||
        getXMLTag(block, 'pubDate');

      return {
        title,
        url: link,
        domain: 'dw.com',
        time: date ? Date.parse(date) || 0 : 0
      };
    }).filter(item => item.title && item.url);

    if (!items.length) {
      throw new Error('DW RSS contained no usable articles');
    }

    return {
      hubs: [{
        country: 'Germany',
        lat: 52.5,
        lon: 13.4,
        n: items.length,
        items: items.slice(0, 5)
      }],
      source: 'DW RSS'
    };

  } finally {
    clearTimeout(timeout);
  }
}

async function fetchNews(span) {
  let gdeltError;

  try {
    const result = await fetchGDELT(span);

    if (result.hubs.length > 0) {
      return result;
    }

    gdeltError = 'GDELT returned no country hubs';

  } catch (error) {
    gdeltError = error.message || String(error);
  }

  console.warn('WorldTrace GDELT fallback:', gdeltError);

  const backup = await fetchDW();

  return {
    ...backup,
    fallback: true
  };
}

module.exports = async (req, res) => {
  const span =
    req.query && req.query.range === 'week'
      ? '7d'
      : '24h';

  const cacheKey = span;
  const cached = memoryCache.get(cacheKey);

  res.setHeader(
    'Cache-Control',
    's-maxage=600, stale-while-revalidate=1200'
  );

  // Serve fresh cached data
  if (cached && Date.now() - cached.time < CACHE_TTL) {
    res.setHeader('X-News-Source', 'memory-cache');
    return res.status(200).json(cached.data);
  }

  try {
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

    res.setHeader(
      'X-News-Source',
      data.source || 'unknown'
    );

    return res.status(200).json(data);

  } catch (error) {
    console.error('WorldTrace news error:', error);

    // Serve previous successful data if both sources fail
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
      error: String(error.message || error),
      hubs: []
    });

  } finally {
    inFlight.delete(cacheKey);
  }
};
