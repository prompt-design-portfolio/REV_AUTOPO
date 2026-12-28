// A sample lead receiver, for reference only. It shows the contract in docs/lead-receiver.md in the fewest lines.
// It keeps leads in memory, alerts nobody and is not meant for real customers.
// Try it: ORIGIN=http://localhost:8000 node docs/sample-receiver/receiver.mjs
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const MOST = 20 * 1024, MANY = 5, WHILE = 10 * 60 * 1000;

export function createReceiver({ origin, store, alert = () => {}, now = Date.now }) {
  const recent = new Map();      // internet address -> the times of its last requests
  const busy = from => { const list = (recent.get(from) || []).filter(t => now() - t < WHILE); list.push(now()); recent.set(from, list); return list.length > MANY; };
  return http.createServer((ask, answer) => {
    const say = status => { answer.writeHead(status, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }); answer.end(); };
    if (ask.method === 'OPTIONS') return say(204);
    if (ask.method !== 'POST') return say(405);
    if (busy(ask.socket.remoteAddress)) return say(429);
    let body = '', over = false;
    ask.setEncoding('utf8');
    ask.on('data', part => { if (over) return; body += part; if (Buffer.byteLength(body) > MOST) { over = true; body = ''; say(413); } });
    ask.on('end', async () => {
      if (over) return;
      let lead;
      try { lead = JSON.parse(body); } catch { return say(400); }
      if (!lead || typeof lead.name !== 'string' || !lead.name.trim() || !/^[2-9]\d{9}$/.test(lead.phone)) return say(422);
      const kept = { ...lead, receivedAt: new Date(now()).toISOString(), firstCallAt: null };
      try { await store(kept); } catch { return say(500); }      // stored first: only then is the answer yes
      say(204);
      Promise.resolve().then(() => alert(kept)).catch(() => {});      // and the slow work afterwards
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const leads = [], port = process.env.PORT || 8787;
  createReceiver({ origin: process.env.ORIGIN || 'http://localhost:8000', store: lead => { leads.push(lead); }, alert: lead => console.log(`A lead came in (${leads.length} so far). ${(lead.brief || []).length} lines in the brief.`) })
    .listen(port, () => console.log(`Listening on http://localhost:${port}`));
}
