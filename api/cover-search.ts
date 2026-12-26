
type VercelRequest = {
  query: Record<string, string | string[] | undefined>;
  method?: string;
};

type VercelResponse = {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  res.setHeader(
    'Cache-Control',
    's-maxage=3600, stale-while-revalidate=86400'
  );

  if (req.method && req.method !== 'GET') {
    return res.status(405).json({
      error: 'Nur GET-Anfragen sind erlaubt.'
    });
  }

  const raw = req.query.query;
  const query = (
    Array.isArray(raw) ? raw[0] : raw || ''
  ).trim();

  if (!query) {
    return res.status(400).json({
      error: 'Bitte gib einen Spieletitel ein.'
    });
  }

  if (query.length > 100) {
    return res.status(400).json({
      error: 'Der Suchbegriff ist zu lang.'
    });
  }

  try {
    const headers = {
      'User-Agent': 'GAMECHEST/0.4 (board game cover lookup)'
    };

    const searchUrl =
      `https://boardgamegeek.com/xmlapi2/search?type=boardgame&query=${encodeURIComponent(query)}`;

    let searchResponse = await fetch(searchUrl, { headers });

    if (searchResponse.status === 202) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      searchResponse = await fetch(searchUrl, { headers });
    }

    if (!searchResponse.ok) {
      throw new Error(
        `BoardGameGeek-Suche: HTTP ${searchResponse.status}`
      );
    }

    const searchXml = await searchResponse.text();

    const ids = [
      ...searchXml.matchAll(/<item\b[^>]*\bid="(\d+)"/g)
    ]
      .map(match => match[1])
      .slice(0, 8);

    if (!ids.length) {
      return res.status(200).json({ results: [] });
    }

    const detailUrl =
      `https://boardgamegeek.com/xmlapi2/thing?id=${ids.join(',')}`;

    let detailResponse = await fetch(detailUrl, { headers });

    if (detailResponse.status === 202) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      detailResponse = await fetch(detailUrl, { headers });
    }

    if (!detailResponse.ok) {
      throw new Error(`Cover-Abruf: HTTP ${detailResponse.status}`);
    }

    const detailXml = await detailResponse.text();

    const blocks = [
      ...detailXml.matchAll(/<item\b([^>]*)>([\s\S]*?)<\/item>/g)
    ];

    const results = blocks
      .map(match => {
        const attrs = match[1];
        const body = match[2];

        const id = attrs.match(/\bid="(\d+)"/)?.[1] || '';

        const name =
          body.match(/<name\b[^>]*type="primary"[^>]*value="([^"]*)"/)?.[1]
          || 'Unbekanntes Spiel';

        const year =
          body.match(/<yearpublished\b[^>]*value="(\d+)"/)?.[1] || '';

        const image = (
          body.match(/<image>([\s\S]*?)<\/image>/)?.[1]
          || body.match(/<thumbnail>([\s\S]*?)<\/thumbnail>/)?.[1]
          || ''
        ).trim();

        return {
          id,
          name: name
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'"),
          year,
          image
        };
      })
      .filter(item => item.id && item.image);

    return res.status(200).json({ results });

  } catch (error) {
    return res.status(502).json({
      error: error instanceof Error
        ? error.message
        : 'Die Cover-Suche ist momentan nicht erreichbar.'
    });
  }
}
