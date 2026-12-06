/* 基于 Chrome DevTools Protocol 的截图工具
 * 用法: node scripts/shot.js <url> <out.png> [evalJS] [width] [height]
 * 依赖：node 18+（内置 fetch / WebSocket），本机已装 Chrome
 */
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;

const url = process.argv[2];
const out = process.argv[3];
const evalJS = process.argv[4] || '';
const width = parseInt(process.argv[5] || '1440', 10);
const height = parseInt(process.argv[6] || '1300', 10);

if (!url || !out) { console.error('用法: node shot.js <url> <out.png> [evalJS]'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitPort() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return await r.json();
    } catch (e) {}
    await sleep(200);
  }
  throw new Error('Chrome 调试端口未就绪');
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); }
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && c.pending.has(msg.id)) {
        const { resolve, reject } = c.pending.get(msg.id);
        c.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

(async () => {
  const userDir = path.join(os.tmpdir(), 'ar_chrome_' + Date.now());
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', '--force-device-scale-factor=1',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
    `--window-size=${width},${height}`, 'about:blank'
  ], { stdio: 'ignore' });

  try {
    await waitPort();
    const tRes = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
    const target = await tRes.json();
    const cdp = await CDP.connect(target.webSocketDebuggerUrl);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: false
    });

    await cdp.send('Page.navigate', { url });
    await sleep(1200);

    if (evalJS) {
      const r = await cdp.send('Runtime.evaluate', {
        expression: evalJS, awaitPromise: true, returnByValue: true
      });
      if (r.exceptionDetails) console.error('页面脚本报错:', JSON.stringify(r.exceptionDetails.text));
      else if (r.result && r.result.value !== undefined) console.log('eval →', JSON.stringify(r.result.value).slice(0, 300));
      await sleep(700);
    }

    // 只截当前视口，避免长页面被压缩成看不清的小图
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log('已保存', out, `(${width}x${height})`);
  } finally {
    chrome.kill();
    try { execSync(`rmdir /s /q "${userDir}"`, { stdio: 'ignore' }); } catch (e) {}
  }
})().catch(e => { console.error(e); process.exit(1); });
