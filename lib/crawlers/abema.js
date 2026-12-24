const ora = require('ora');
const puppeteer = require('puppeteer');

const { delay, fetch, matchBangumi } = require('../utils.js');
const { connect } = require("puppeteer-real-browser");

const pageSize = 100;
const abemaApi = 'https://api.p-c3-e.abema-tv.com/v1';
let token;

exports.multiSeason = true;

async function getAllBangumi(token, page) {
    const spinner = ora(`Crawling page ${page}/?`).start();
    const data = await fetch(`${abemaApi}/video/featureGenres/animation/cards?onlyFree=false&limit=${pageSize}&next=${page*pageSize}`, {
        headers: {
            'Authorization': `Bearer ${token}`
        }
    })
        .then((res) => res.json());

    const items = await Promise.all(data.cards
        .filter((title) => !title.seriesId.startsWith('218-')) // filter 特番
        .map(async (title) => {
        const img = `${title.thumbComponent.urlPrefix}/${title.thumbComponent.filename}`;
        const seriesData = await fetch(`${abemaApi}/contentlist/series/${title.seriesId}?includes=liveEvent%2Cslot`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }).then((res) => res.json());

        if(seriesData.seasons && seriesData.seasons.length > 1){
            return seriesData.seasons.map((season) => {
                return { id: title.seriesId, title: `${title.title} ${season.name}`, img };
            });
        } else {
            return { id: title.seriesId, title: title.title, img };
        }
    }));
    await delay(500);
    spinner.stop();
    if (items.length > 0) {
        return items.flat().concat(await getAllBangumi(token, page + 1));
    }
    return items.flat();
}

async function getToken() {
    const { page, browser } = await connect({headless: true});
    await page.goto("https://abema.tv/video/genre/animation");
    await page.waitForNetworkIdle();
    const token = await page.evaluate(() => {
        let abm_token = null;
        for (let i = 0; i < localStorage.length; i++) {
            if (localStorage.key(i) === 'abm_token') {
                abm_token = localStorage.getItem(localStorage.key(i));
            };
        }
        return abm_token;
    });
    await browser.close();

    return token;
}

exports.getAll = async function getAll() {
    token = await getToken();
    return getAllBangumi(token, 0);
};

exports.getBegin = async function getBegin() {
    return '';
};

exports.matchBangumi = async (input, items) => {
    return matchBangumi(input, { items });
}

exports.getIsBangumiOffline = async (id) => {
    if(token === undefined)
        token = await getToken();
    const data = await fetch(`${abemaApi}/video/series/${id}`, {
        headers: {
            Authorization: `Bearer ${token}`,
        },
    })
        .then((res) => res.json());
    return !(id === data.id);
}
