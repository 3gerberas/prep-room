// Render an SVG to a PNG with Chromium, for checking a redrawn picture against its scan.
//   node tools/data/render_svg.mjs <in.svg> <out.png> [width]
// Run with Node from app's runtime (see CLAUDE.md); it uses app/node_modules/playwright-core.
import { chromium } from '../../app/node_modules/playwright-core/index.mjs';
import { readFileSync } from 'node:fs';

const [, , input, output, width = '1000'] = process.argv;
const svg = readFileSync(input, 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(width), height: 800 }, deviceScaleFactor: 1 });
await page.setContent(`<body style="margin:0;background:#fff"><img id="f" style="display:block;width:${width}px" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body>`);
await page.locator('#f').screenshot({ path: output });
await browser.close();
