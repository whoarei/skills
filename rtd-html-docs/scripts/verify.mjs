#!/usr/bin/env node
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

function parseArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '--help') result.help = true;
    else if (['--output-dir', '--playwright', '--browser', '--expected-default'].includes(token)) {
      if (!argv[index + 1] || argv[index + 1].startsWith('--')) throw new Error(`Missing value for ${token}`);
      result[token.slice(2)] = argv[++index];
    } else if (!token.startsWith('--') && !result.file) result.file = token;
    else throw new Error(`Unexpected argument: ${token}`);
  }
  return result;
}

function loadPlaywright(modulePath) {
  const require = createRequire(import.meta.url);
  if (modulePath) return require(path.resolve(modulePath));
  const fromWorkspace = createRequire(path.join(process.cwd(), 'package.json'));
  for (const candidate of [fromWorkspace, require]) {
    try { return candidate('playwright'); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw new Error('Playwright was not found. Point --playwright to an existing module or install it in your chosen test environment.');
}

function findBrowser(explicit) {
  if (explicit) return path.resolve(explicit);
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'
  ].filter(Boolean);
  return candidates.find(candidate => existsSync(candidate));
}

function assert(condition, message) { if (!condition) throw new Error(message); }

async function palette(page) {
  return page.evaluate(() => {
    const color = (selector, property) => {
      const element = document.querySelector(selector);
      return element ? getComputedStyle(element)[property] : null;
    };
    return {
      theme: document.documentElement.dataset.theme,
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      colorScheme: getComputedStyle(document.documentElement).colorScheme,
      text: color('main', 'color'), background: color('main', 'backgroundColor'),
      link: color('main a', 'color'), code: color('pre', 'backgroundColor'),
      table: color('th', 'backgroundColor'), callout: color('.callout', 'backgroundColor'),
      diagram: color('.diagram rect', 'fill'), diagramText: color('.diagram text', 'fill')
    };
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node verify.mjs <document.html> [--output-dir <dir>] [--playwright <module-path>] [--browser <executable>] [--expected-default apricot]');
    return;
  }
  if (!args.file) throw new Error('Provide an HTML file; use --help for usage');
  const input = path.resolve(args.file);
  await fs.access(input);
  const outputDir = args['output-dir'] ? path.resolve(args['output-dir']) : await fs.mkdtemp(path.join(os.tmpdir(), 'rtd-html-docs-'));
  await fs.mkdir(outputDir, { recursive: true });
  const playwright = loadPlaywright(args.playwright || process.env.PLAYWRIGHT_MODULE_PATH);
  const executablePath = findBrowser(args.browser);
  const browser = await playwright.chromium.launch({ headless: true, ...(executablePath && { executablePath }) });
  const report = { input, outputDir, defaultTheme: args['expected-default'] || 'apricot', checks: {}, palettes: {} };
  const pageErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(pathToFileURL(input).href, { waitUntil: 'load' });
    const responsive = await page.locator('html').getAttribute('data-rtd-layout') === '2';
    assert(await page.locator('main h1').count() === 1, 'The document must have one main title');
    const directory = await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll('[id]'), node => node.id);
      const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
      const targets = Array.from(document.querySelectorAll('.sidebar nav a[href^="#"]'), link => {
        let id = link.getAttribute('href').slice(1);
        try { id = decodeURIComponent(id); } catch (_) { /* Use a literal ID if decoding fails. */ }
        return { id, exists: !!document.getElementById(id) };
      });
      const runtimeURLs = Array.from(document.querySelectorAll('script[src], link[rel="stylesheet"][href]'), node => node.src || node.href).filter(url => /^https?:/i.test(url));
      return { duplicates, targets, runtimeURLs };
    });
    assert(!directory.duplicates.length, `Duplicate IDs: ${directory.duplicates.join(', ')}`);
    assert(directory.targets.length > 0 && directory.targets.every(target => target.exists), 'Directory has a missing or empty target');
    assert(!directory.runtimeURLs.length, 'The offline document loads remote scripts or styles');
    report.checks.directory = directory.targets.length;
    report.checks.offlineRuntime = true;
    const defaultTheme = (await palette(page)).theme;
    assert(defaultTheme === report.defaultTheme, `Expected default ${report.defaultTheme}, received ${defaultTheme}`);
    assert(await page.locator('#theme-select').inputValue() === defaultTheme, 'The selector disagrees with the initial theme');
    const mainText = await page.locator('main').textContent();
    await page.screenshot({ path: path.join(outputDir, 'default.png') });
    const themeIds = await page.locator('#theme-select option').evaluateAll(options => options.map(option => option.value));
    assert(themeIds.length && new Set(themeIds).size === themeIds.length, 'Theme IDs are empty or duplicated');
    let storageKey;
    for (const theme of themeIds) {
      await page.locator('#theme-select').selectOption(theme);
      const screen = await palette(page);
      assert(screen.theme === theme, `Switching to ${theme} failed`);
      storageKey = await page.evaluate(() => {
        try { return Object.keys(localStorage).find(key => localStorage.getItem(key) === document.documentElement.dataset.theme); }
        catch (_) { return null; }
      });
      if (storageKey) {
        await page.reload();
        assert((await palette(page)).theme === theme && await page.locator('#theme-select').inputValue() === theme, `Reload did not restore ${theme}`);
      }
      await page.emulateMedia({ media: 'print' });
      const printed = await palette(page);
      assert(JSON.stringify(screen) === JSON.stringify(printed), `Print colors differ from the ${theme} screen palette`);
      assert(await page.locator('.sidebar').isHidden(), 'The sidebar remains visible when printing');
      await page.emulateMedia({ media: 'screen' });
      report.palettes[theme] = { screenAndPrintMatch: true, persistence: !!storageKey };
      if (theme === 'dark') await page.screenshot({ path: path.join(outputDir, 'dark.png') });
    }
    report.checks.palettes = themeIds.length;
    report.checks.printColorsFollowSelection = true;
    const viewports = [[1440, 1000], [1024, 768], [390, 844]];
    if (responsive) viewports.push([320, 640]);
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo(0, 0));
      for (const theme of themeIds) {
        await page.locator('#theme-select').selectOption(theme);
        const layout = await page.evaluate(() => {
          const button = document.getElementById('print-button').getBoundingClientRect();
          const select = document.getElementById('theme-select').getBoundingClientRect();
          const fits = rect => rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
          return { width: document.documentElement.scrollWidth, buttonVisible: fits(button), selectorFits: fits(select) };
        });
        assert(layout.width <= width, `Page overflow at ${width}px in ${theme}`);
        assert(layout.buttonVisible && layout.selectorFits, `Controls are clipped at ${width}px in ${theme}`);
      }
      if (responsive && width <= 540) {
        const mobile = await page.evaluate(() => {
          const visible = selector => Array.from(document.querySelectorAll(selector)).filter(node => node.clientWidth > 0);
          const commands = visible('main .shell-line pre');
          const fields = visible('main table[data-fields]');
          return {
            commands: commands.length, fields: fields.length,
            commandsFit: commands.every(pre => pre.scrollWidth <= pre.clientWidth + 1),
            fieldsFit: fields.every(table => table.scrollWidth <= table.parentElement.clientWidth + 1 &&
              Array.from(table.tBodies).every(body => Array.from(body.rows).every(row =>
                row.lastElementChild.getBoundingClientRect().top >= row.firstElementChild.getBoundingClientRect().bottom - 1)))
          };
        });
        assert(mobile.commandsFit, `Single-line command requires horizontal scrolling at ${width}px`);
        assert(mobile.fieldsFit, `Parameter table did not reflow at ${width}px`);
        (report.checks.mobileComponents ??= {})[width] = mobile;
      }
      if (width === 390) {
        await page.locator('#theme-select').selectOption(defaultTheme);
        await page.screenshot({ path: path.join(outputDir, 'mobile.png') });
      }
    }
    report.checks.viewports = viewports;
    await page.setViewportSize({ width: 1440, height: 1000 });
    const link = page.locator('.sidebar nav a').first();
    const href = await link.getAttribute('href');
    await link.click();
    await page.waitForFunction(fragment => location.hash === fragment, href);
    const targetVisible = await page.evaluate(fragment => {
      const target = document.getElementById(decodeURIComponent(fragment.slice(1)));
      const rect = target.getBoundingClientRect();
      return rect.top < innerHeight && rect.bottom > 0;
    }, href);
    assert(targetVisible, 'Directory click did not reveal its section');
    report.checks.anchorNavigation = true;
    if (responsive) {
      const last = page.locator('.sidebar nav a').last();
      await last.click();
      await page.waitForFunction(() => {
        const current = document.querySelector('.sidebar nav a[aria-current="location"]');
        return current && current === document.querySelector('.sidebar nav a:last-child') && current.hash === location.hash;
      }, null, { timeout: 3000 });
      report.checks.lastSectionActive = true;
    }
    await page.evaluate(() => { window.__rtdPrintCalled = false; window.print = () => { window.__rtdPrintCalled = true; }; });
    await page.locator('#print-button').click();
    assert(await page.evaluate(() => window.__rtdPrintCalled), 'PDF button did not call window.print()');
    report.checks.printButton = true;
    const states = await page.locator('details').evaluateAll(nodes => nodes.map(node => node.open));
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    assert(await page.locator('details:not([open])').count() === 0, 'Some examples remain collapsed when printing');
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert(JSON.stringify(states) === JSON.stringify(await page.locator('details').evaluateAll(nodes => nodes.map(node => node.open))), 'Expanded states were not restored');
    report.checks.printExpansionAndRestore = true;
    await page.locator('#theme-select').selectOption(defaultTheme);
    await page.emulateMedia({ media: 'print' });
    assert(await page.locator('.sidebar').isHidden(), 'PDF export must use print layout');
    if (responsive) assert(await page.locator('.code-bar:visible').count() === 0, 'Code controls are visible in print');
    await page.pdf({ path: path.join(outputDir, 'print-check.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
    await page.emulateMedia({ media: 'screen' });
    assert(JSON.stringify(states) === JSON.stringify(await page.locator('details').evaluateAll(nodes => nodes.map(node => node.open))), 'Generating PDF changed expanded states');
    assert(await page.locator('main').textContent() === mainText, 'Verification unexpectedly changed document text');
    report.checks.documentTextPreserved = true;
    if (storageKey) {
      await page.evaluate(key => localStorage.setItem(key, 'unknown-theme'), storageKey);
      await page.reload();
      assert((await palette(page)).theme === defaultTheme, 'An invalid saved preference did not fall back to the default');
      report.checks.invalidPreferenceFallback = true;
    }
    const blocked = await context.newPage();
    blocked.on('pageerror', error => pageErrors.push(error.message));
    await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage blocked', 'SecurityError'); } }));
    await blocked.goto(pathToFileURL(input).href);
    const otherTheme = themeIds.find(theme => theme !== defaultTheme) || defaultTheme;
    await blocked.locator('#theme-select').selectOption(otherTheme);
    assert((await palette(blocked)).theme === otherTheme, 'Blocked storage prevented palette switching');
    report.checks.storageBlockedFallback = true;
    const noJSContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 1000 } });
    const noJS = await noJSContext.newPage();
    await noJS.goto(pathToFileURL(input).href);
    assert(await noJS.locator('main h1').isVisible() && await noJS.locator('.theme-control').isHidden(), 'The document is not readable without JavaScript');
    assert((await palette(noJS)).theme === defaultTheme, 'The default palette requires JavaScript');
    if (responsive) {
      // Compare with the unenhanced source. Never write test data to the system clipboard.
      const original = await noJS.locator('main pre > code').allTextContents();
      const enhanced = await blocked.locator('main pre > code').allTextContents();
      assert(JSON.stringify(original) === JSON.stringify(enhanced), 'Code text changed during highlighting');
      const copied = await blocked.evaluate(async () => {
        const texts = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => texts.push(text) } });
        const controls = document.querySelectorAll('main .snippet .copy-code');
        for (const button of controls) {
          button.click();
          await Promise.resolve();
          if (texts.at(-1) !== button.closest('.snippet').querySelector('pre > code').textContent) return -1;
        }
        return texts.length;
      });
      assert(copied === await noJS.locator('main pre:not([data-no-copy]) > code').count(), 'Copy controls are missing or returned different text');
      report.checks.copiedCodeBlocks = copied;
    }
    await noJSContext.close();
    report.checks.noJavaScriptFallback = true;
    assert(pageErrors.length === 0, `Browser errors: ${pageErrors.join('; ')}`);
    report.checks.browserErrors = 0;
    report.passed = true;
  } catch (error) {
    report.passed = false;
    report.error = error.message;
    throw error;
  } finally {
    await fs.writeFile(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    await browser.close();
  }
  console.log(JSON.stringify(report, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
