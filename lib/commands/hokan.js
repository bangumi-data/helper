const path = require('path');
const fs = require('fs-extra');
const ora = require('ora');

const crawler = require('../crawlers/index.js');
const { fetch, walk } = require('../utils.js');

async function getExclusions(site) {
  const spinner = ora('Filtering exclusions').start();
  const api = `https://cdn.jsdelivr.net/gh/bangumi-data/helper@master/exclusions/${site}.txt`;
  const remote = await fetch(api).then((res) => (res.ok ? res.text() : '')).catch(() => '');
  const exclusionFile = path.resolve(__dirname, `../../exclusions/${site}.txt`);
  const local = await fs.readFile(exclusionFile).catch(() => '');
  spinner.stop();
  return [...new Set(`${remote}\n${local}`.trim().split(/\r?\n/))];
}

async function housekeepExclusions(site, items, exclusions) {
  const spinner = ora('Housekeeping exclusions').start();
  const itemIds = items.map((item) => item.id);
  const validExclusions = exclusions.filter((id) => itemIds.includes(id));
  const exclusionFile = path.resolve(__dirname, `../../exclusions/${site}.txt`);
  await fs.outputFile(exclusionFile, validExclusions.join('\n'));
  spinner.stop();
}

async function getExistences(input, site) {
  const spinner = ora('Filtering existences').start();
  const files = await walk(input, (item) => /\d\d\.json$/.test(item));
  const items = await Promise.all(files.map((file) => fs.readJson(file)))
    .then((results) => [].concat(...results));
  spinner.stop();
  return [].concat(...items.map((item) => item.sites))
    .filter((x) => typeof x === 'object')
    .filter((x) => x.site === site)
    .map((x) => x.id);
}

module.exports = async function hokan({ site, input, output }) {
  if (!crawler[site] || !crawler[site].getAll) {
    throw new Error(`${site} is not supported now.`);
  }
  const items = await crawler[site].getAll();
  console.log(`Total: ${items.length} items`);
  const exclusions = await getExclusions(site);
  await housekeepExclusions(site, items, exclusions);
  const existences = await getExistences(input, site);
  const multiSeason = crawler[site].multiSeason === true; // keep new season after filtering
  const existingCounts = new Map();
  if (multiSeason) {
    for (const id of existences) {
      existingCounts.set(id, (existingCounts.get(id) || 0) + 1);
    }
  }
  let todos = items
    .filter((item) => !exclusions.includes(item.id))
    .filter((item) => {
      if (!multiSeason) {
        return !existences.includes(item.id);
      }
      const count = existingCounts.get(item.id) || 0;
      if (count > 0) {
        existingCounts.set(item.id, count - 1);
        return false;
      }
      return true;
    })
    .map((item) => ({ site, ...item }));
  console.log(`After filtering: ${todos.length} items`);
  if(crawler[site].matchBangumi){
    todos = await crawler[site].matchBangumi(input, todos);
    console.log(`After matching: ${todos.length} items`);
  }
  if (!todos.length) {
    console.log('There is no bangumi needs hokan');
    return;
  }
  const outputFile = path.resolve(output, `0000/${site}.json`);
  await fs.outputJson(outputFile, todos, { spaces: 2 });
  console.log(`Data is outputed to ${outputFile}`);
};
