import { mkdir, writeFile } from 'node:fs/promises';

const base = 'https://raw.githubusercontent.com/jothachil/finassets/main';
async function download(path) {
  const response = await fetch(`${base}/${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.text();
}

const metadata = JSON.parse(await download('data/logos.json'));
const banks = metadata.find(category => category.id === 'banks').items;
await mkdir('public/bank-logos', { recursive: true });
for (let i = 0; i < banks.length; i += 8) {
  await Promise.all(banks.slice(i, i + 8).map(async ({ slug }) => {
    if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Invalid bank slug');
    const svg = await download(`assets/banks/${slug}.svg`);
    if (!svg.includes('<svg') || /<script|<foreignObject|\son\w+\s*=|(?:href|src)\s*=\s*["'](?:https?:|javascript:)/i.test(svg)) {
      throw new Error(`Unexpected SVG content for ${slug}`);
    }
    await writeFile(`public/bank-logos/${slug}.svg`, svg);
  }));
}
await writeFile('src/lib/bankLogos.json', JSON.stringify(banks, null, 2) + '\n');
await writeFile('public/bank-logos/LICENSE.txt', await download('LICENSE'));
console.log(`Imported ${banks.length} bank logos from FinAssets.`);
