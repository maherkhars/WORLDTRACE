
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
  'Mexico':[19.4,-99.1],
  'Qatar':[25.3,51.5]
};

const CACHE_TTL = 10 * 60 * 1000;
const memoryCache = new Map();
const translationCache = new Map();
const inFlight = new Map();

const RSS_SOURCES = [
  {
    name:'DW',
    country:'Germany',
    url:'https://rss.dw.com/rdf/rss-en-all'
  },
  {
    name:'BBC',
    country:'United Kingdom',
    url:'https://feeds.bbci.co.uk/news/world/rss.xml'
  },
  {
    name:'Al Jazeera',
    country:'Qatar',
    url:'https://www.aljazeera.com/xml/rss/all.xml'
  },
  {
    name:'France 24',
    country:'France',
    url:'https://www.france24.com/en/rss'
  },
  {
    name:'NPR',
    country:'United States',
    url:'https://feeds.npr.org/1004/rss.xml'
  }
];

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

function getFeedLink(block) {
  const normal = getXMLTag(block, 'link');

  if (normal && /^https?:\/\//i.test(normal)) {
    return normal;
  }

  const atom = block.match(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i
  );

  return atom ? decodeXML(atom[1]) : normal;
}

/* ---------------------------------
   Arabic news translation
---------------------------------- */

async function translateToArabic(text) {
  const original = String(text || '').trim();

  if (!original) return original;

  if (/[\u0600-\u06FF]/.test(original)) {
    return original;
  }

  if (translationCache.has(original)) {
    return translationCache.get(original);
  }

  const hasArabic = value =>
    /[\u0600-\u06FF]/.test(value || '');

  // المحاولة الأولى: Google Translate
  try {
    const url =
      'https://translate.googleapis.com/translate_a/single' +
      '?client=gtx&sl=en&tl=ar&dt=t&q=' +
      encodeURIComponent(original.slice(0, 500));

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error('Google status ' + response.status);
    }

    const data = await response.json();

    const translated = Array.isArray(data[0])
      ? data[0].map(part => part[0] || '').join('').trim()
      : '';

    if (hasArabic(translated)) {
      translationCache.set(original, translated);
      return translated;
    }

    throw new Error('Google returned no Arabic text');

  } catch (googleError) {
    console.warn('Google translation failed:', googleError.message);
  }

  // المحاولة الثانية: MyMemory
  try {
    const url =
      'https://api.mymemory.translated.net/get?q=' +
      encodeURIComponent(original.slice(0, 450)) +
      '&langpair=en|ar';

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error('MyMemory status ' + response.status);
    }

    const data = await response.json();

    const translated = decodeXML(
      data.responseData?.translatedText || ''
    );

    if (
      data.responseStatus === 200 &&
      hasArabic(translated)
    ) {
      translationCache.set(original, translated);
      return translated;
    }

    throw new Error('MyMemory returned no valid Arabic translation');

  } catch (error) {
    console.error('All translation services failed:', error.message);
  }

  return original;
}



    // حفظ الترجمة في الذاكرة
    if (translationCache.size > 1500) {
      translationCache.clear();
    }

    translationCache.set(original, translated);

    return translated;

  } catch (error) {
    console.warn('WorldTrace translation error:', error.message);

    // في حال فشل الترجمة نحتفظ بالعنوان الأصلي
    return original;

  } finally {
    clearTimeout(timeout);
  }
}

async function translateNewsToArabic(data) {
  const allItems = [];

  (data.hubs || []).forEach(group => {
    (group.items || []).forEach(item => {
      allItems.push(item);
    });
  });

  let index = 0;

  async function worker() {
    while (index < allItems.length) {
      const current = index++;
      const item = allItems[current];

      const originalTitle = item.title || '';

      const arabicTitle = await translateToArabic(originalTitle);

      item.originalTitle = originalTitle;
      item.title_ar = arabicTitle;
      item.title = arabicTitle;
    }
  }

  const workers = Array.from(
    {length:8},
    () => worker()
  );

  await Promise.all(workers);

  return {
    ...data,
    language:'ar'
  };
}

/* ---------------------------------
   GDELT
---------------------------------- */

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
      signal:controller.signal
    });

    if (!r.ok) {
      throw new Error('GDELT status ' + r.status);
    }

    const data = await r.json();
    const by = {};

    (data.articles || []).forEach(a => {
      const country = a.sourcecountry;
      const coords = C[country];

      if (!coords || !a.url || !a.title) return;

      const group = by[country] || (by[country] = {
        country,
        lat:coords[0],
        lon:coords[1],
        n:0,
        items:[]
      });

      group.n++;

      if (group.items.length < 20) {
        group.items.push({
          title:a.title,
          url:a.url,
          domain:a.domain || 'GDELT',
          time:ts(a.seendate)
        });
      }
    });

    return {
      hubs:Object.values(by),
      source:'GDELT'
    };

  } finally {
    clearTimeout(timeout);
  }
}

/* ---------------------------------
   RSS
---------------------------------- */

async function fetchRSS(source) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const r = await fetch(source.url, {
      signal:controller.signal,
      headers:{
        'User-Agent':'WorldTrace/1.0'
      }
    });

    if (!r.ok) {
      throw new Error(source.name + ' RSS status ' + r.status);
    }

    const xml = await r.text();

    const blocks =
      xml.match(/<item\b[\s\S]*?<\/item>/gi) ||
      xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ||
      [];

    const items = blocks.map(block => {
      const title = getXMLTag(block, 'title');
      const link = getFeedLink(block);

      const date =
        getXMLTag(block, 'pubDate') ||
        getXMLTag(block, 'dc:date') ||
        getXMLTag(block, 'published') ||
        getXMLTag(block, 'updated');

      return {
        title,
        url:link,
        domain:source.name,
        time:date ? (Date.parse(date) || 0) : 0
      };
    }).filter(item =>
      item.title &&
      /^https?:\/\//i.test(item.url || '')
    );

    return {
      source,
      items
    };

  } finally {
    clearTimeout(timeout);
  }
}

async function fetchRSSFallback() {
  const results = await Promise.allSettled(
    RSS_SOURCES.map(fetchRSS)
  );

  const by = {};
  const seen = new Set();

  results.forEach(result => {
    if (result.status !== 'fulfilled') return;

    const {source, items} = result.value;
    const coords = C[source.country];

    if (!coords) return;

    const group = by[source.country] || (by[source.country] = {
      country:source.country,
      lat:coords[0],
      lon:coords[1],
      n:0,
      items:[]
    });

    items.forEach(item => {
      if (seen.has(item.url)) return;

      seen.add(item.url);
      group.n++;

      if (group.items.length < 40) {
        group.items.push(item);
      }
    });
  });

  const hubs = Object.values(by)
    .filter(group => group.items.length > 0);

  if (!hubs.length) {
    throw new Error('All international RSS sources failed');
  }

  hubs.forEach(group => {
    group.items.sort((a,b) => b.time - a.time);
  });

  return {
    hubs,
    source:'International RSS',
    fallback:true
  };
}

/* ---------------------------------
   Fetch and translate
---------------------------------- */

async function fetchNews(span) {
  let gdeltError;

  try {
    const result = await fetchGDELT(span);

    if (result.hubs.length > 0) {
      return await translateNewsToArabic(result);
    }

    gdeltError = 'GDELT returned no country hubs';

  } catch (error) {
    gdeltError = error.message || String(error);
  }

  console.warn('WorldTrace GDELT fallback:', gdeltError);

  const fallback = await fetchRSSFallback();

  return await translateNewsToArabic(fallback);
}

/* ---------------------------------
   API handler
---------------------------------- */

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
          time:Date.now()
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

    if (cached && cached.data) {
      res.setHeader('X-News-Source', 'stale-cache');

      return res.status(200).json({
        ...cached.data,
        cached:true,
        cachedAt:new Date(cached.time).toISOString()
      });
    }

    res.setHeader('Retry-After', '600');

    return res.status(503).json({
      error:String(error.message || error),
      hubs:[]
    });

  } finally {
    inFlight.delete(cacheKey);
  }
};
