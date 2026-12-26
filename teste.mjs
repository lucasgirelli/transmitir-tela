// Três pessoas na mesma sala, duas transmitindo juntas. Usa o servidor público do PeerJS.
// Rodar: npm i playwright && npx playwright install chromium && node teste.mjs
import { chromium } from 'playwright';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('./index.html', import.meta.url));
const srv = http.createServer((_, r) => r.setHeader('content-type', 'text/html').end(html)).listen(0);
const sala = 'TESTE' + Math.random().toString(36).slice(2, 10).toUpperCase();
const url = `http://localhost:${srv.address().port}/#${sala}`;
const nav = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });

async function pessoa(nome) {
  const ctx = await nav.newContext();
  const p = await ctx.newPage();
  p.on('pageerror', e => { console.error(nome, e); process.exitCode = 1; });
  await p.addInitScript(nome => {
    localStorage.nome = nome;
    navigator.mediaDevices.getDisplayMedia = async () => {   // tela falsa: um canvas mudando
      const c = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
      const g = c.getContext('2d');
      setInterval(() => { g.fillStyle = `hsl(${Date.now() / 10 % 360} 80% 50%)`; g.fillRect(0, 0, 640, 360); }, 33);
      return c.captureStream(30);
    };
  }, nome);
  await p.goto(url);
  return p;
}
const vendo = (p, nomes, ms = 40000) => p.waitForFunction(n =>
  JSON.stringify([...document.querySelectorAll('figure')].filter(f => f.querySelector('video').videoWidth)
    .map(f => f.textContent).sort()) === JSON.stringify(n), [...nomes].sort(), { timeout: ms });
const naSala = (p, nomes, ms = 40000) => p.waitForFunction(n =>
  n.every(x => document.getElementById('status').textContent.includes(x)), nomes, { timeout: ms });
const passo = t => console.log('ok:', t);

const [a, b] = await Promise.all([pessoa('Ana'), pessoa('Beto')]);   // entram ao mesmo tempo
await naSala(a, ['Beto']); await naSala(b, ['Ana']); passo('dois entram juntos e se acham');
await a.click('#btnTela'); await b.click('#btnTela');
await vendo(a, ['Você', 'Beto']); await vendo(b, ['Você', 'Ana']); passo('dois transmitem ao mesmo tempo');
const c = await pessoa('Caio');
await vendo(c, ['Ana', 'Beto']); passo('quem chega depois vê as duas telas');
await a.click('#btnTela');
await vendo(c, ['Beto']); await vendo(b, ['Você']); passo('parar tira a tela dos outros');
await a.click('#btnTela');
await vendo(c, ['Ana', 'Beto']); passo('transmitir de novo volta');
await b.close();
await vendo(c, ['Ana']); await vendo(a, ['Você']); passo('um sai e a sala continua');
await c.reload();
await vendo(c, ['Ana']); passo('recarregar volta para a sala sozinho');
await c.evaluate(() => { peer.disconnect(); document.getElementById('btnTela').click(); });
await vendo(a, ['Você', 'Caio']); await vendo(c, ['Você', 'Ana']); passo('cai do servidor, transmite mesmo assim e reconecta');
await c.click('#btnTela');
await a.fill('#nome', 'Aninha'); await a.press('#nome', 'Enter');
await naSala(c, ['Aninha']); passo('troca de nome chega');
await a.evaluate(() => peer.destroy());
await vendo(c, []); await vendo(c, ['Aninha']); passo('queda total: volta e retoma a transmissão');
await c.screenshot({ path: process.env.FOTO || 'teste.png' });
assert.equal(process.exitCode ?? 0, 0);
await nav.close(); srv.close();
