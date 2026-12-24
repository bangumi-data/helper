const cheerio = require('cheerio');
const { fetch, matchBangumi } = require('../utils.js');

const PAGE_ID = 'page-00ef9b51-0ed0-4883-b1e4-fd5a075c7f54';  // Anime

function extractIdFromUrl(url) {
  if (!url) {
    return null;
  }
  const match = url.match(/\/browse\/entity-([^/?#]+)/);
  return match ? match[1] : null;
}

function parseFromNextData($) {
  const scriptText = $('#__NEXT_DATA__').html();
  if (!scriptText) {
    return [];
  }

  let data;
  try {
    data = JSON.parse(scriptText);
  } catch (err) {
    return [];
  }

  const mainContent = (
    data
    && data.props
    && data.props.pageProps
    && data.props.pageProps.stitchDocument
    && data.props.pageProps.stitchDocument.mainContent
  ) || [];
  const items = [];

  for (const section of mainContent) {
    if (!section || !Array.isArray(section.items)) {
      continue;
    }
    for (const slider of section.items) {
      if (!slider || !Array.isArray(slider.children)) {
        continue;
      }
      for (const sliderItem of slider.children) {
        if (!sliderItem) {
          continue;
        }
        const cards = Array.isArray(sliderItem.children)
          ? sliderItem.children
          : [sliderItem];
        for (const card of cards) {
          if (!card) {
            continue;
          }
          const id = card._id || extractIdFromUrl(card.url);
          const title = typeof card.title === 'string' ? card.title.trim() : '';
          if (id && title) {
            items.push({ id, title });
          }
        }
      }
    }
  }

  return items;
}

function parseFromList($) {
  const items = [];

  $('ul li a[href*="/browse/entity-"]').each((_, el) => {
    const $a = $(el);
    const id = extractIdFromUrl($a.attr('href'));
    const rawTitle = $a.attr('aria-label') || $a.find('img').attr('alt') || $a.text() || '';
    const title = rawTitle.trim();

    if (id && title) {
      items.push({ id, title });
    }
  });

  return items;
}

async function getAllByLang(language) {
  const url = `https://www.disneyplus.com/${language}/browse/${PAGE_ID}`;
  const html = await fetch(url).then((res) => {
    if (!res.ok) {
      throw new Error(`Failed to fetch Disney+ (${language}): HTTP ${res.status}`);
    }
    return res.text();
  });

  const $ = cheerio.load(html);
  const items = parseFromNextData($);
  if (items.length > 0) {
    return items;
  }
  return parseFromList($);
}

exports.getAll = async function getAll() {
  const [itemsJP, itemsEN] = await Promise.all([
    getAllByLang('ja-jp'),
    getAllByLang('en-jp'),
  ]);

  const itemMap = new Map();

  for (const item of itemsJP) {
    if (!itemMap.has(item.id)) {
      itemMap.set(item.id, {
        id: item.id,
        title: item.title,
        enTitle: null,
      });
    }
  }

  for (const item of itemsEN) {
    const existing = itemMap.get(item.id);
    if (existing) {
      if (!existing.enTitle) {
        existing.enTitle = item.title;
      }
    } else {
      itemMap.set(item.id, {
        id: item.id,
        title: item.title,
        enTitle: item.title,
      });
    }
  }

  return Array.from(itemMap.values()).map((item) => {
    const titleTranslate = {};
    if (item.enTitle) {
      titleTranslate.en = [item.enTitle];
    }

    return {
      id: item.id,
      title: item.title,
      titleTranslate,
    };
  });
};

exports.getBegin = async function getBegin(id) {
  return '';
};

exports.matchBangumi = async (input, items) => matchBangumi(input, { items });

exports.getIsBangumiOffline = async (id) => {
  const url = `https://www.disneyplus.com/zh-hk/browse/entity-${id}`;
  return await fetch(url).then((res) => res.status === 404);
};
