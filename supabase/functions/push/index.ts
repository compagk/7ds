// Edge Function "push": sends chat alerts to phones and closed browsers (Web Push, RFC 8291 + VAPID RFC 8292).
// The database trigger public.push_fanout() calls it with the message and the push addresses of the
// people who may read it, plus a shared key. This function only encrypts and delivers; it reads
// nothing else. Addresses the push service says are gone (404/410) are removed.
//
// Keys live in the database's Vault and are read once through public.push_config() (service role
// only): push_hook_secret (the shared key the trigger sends), push_vapid_public (raw P-256 point,
// base64url; also in campaigns/js/dock.js), push_vapid_private (the private scalar d, base64url) and
// push_vapid_subject (https: or mailto: contact for push services). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. (For local tests the same names in upper
// case can come from the environment instead.) Deploy with JWT verification off: the shared key is the check.

type Sub = { endpoint: string; p256dh: string; auth: string };
type Msg = { title: string; body: string; tag: string; route: string; kind: string; id: string };

let conf: Record<string, string> | null = null;
async function config(): Promise<Record<string, string>> {
  if (conf) return conf;
  const local = env('PUSH_HOOK_SECRET');
  if (local) return conf = { push_hook_secret: local, push_vapid_public: env('VAPID_PUBLIC_KEY'), push_vapid_private: env('VAPID_PRIVATE_KEY'), push_vapid_subject: env('VAPID_SUBJECT') };
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/push_config`, { method: 'POST', body: '{}',
    headers: { 'Content-Type': 'application/json', ...svc() } });
  if (!r.ok) throw new Error('push_config ' + r.status);
  const c = await r.json();
  if (c?.push_hook_secret && c.push_vapid_private) conf = c; // (kept only once it is set up)
  return c || {};
}
// The service key goes in apikey; a JWT-style key also goes in Authorization (new sb_secret_ keys must not).
const svc = (): Record<string, string> => { const k = env('SUPABASE_SERVICE_ROLE_KEY'); return k.startsWith('sb_') ? { apikey: k } : { apikey: k, Authorization: 'Bearer ' + k }; };
const env = (k: string): string => ((globalThis as any).Deno ? (globalThis as any).Deno.env.get(k) : (globalThis as any).process?.env?.[k]) || '';
const te = new TextEncoder();
const b64u = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a: Uint8Array[]): Uint8Array => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> => {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
};

// RFC 8291: one aes128gcm record for the browser's key pair.
export async function encrypt(sub: Sub, text: string): Promise<Uint8Array> {
  const ua = unb64u(sub.p256dh), secret = unb64u(sub.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(te.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = asPub.length;
  return cat(head, asPub, ct);
}

let signer: CryptoKey | null = null;
async function vapid(endpoint: string): Promise<string> {
  const c = await config(), pub = unb64u(c.push_vapid_public);
  if (!signer) signer = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: c.push_vapid_private, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o: unknown) => b64u(te.encode(JSON.stringify(o)));
  const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: c.push_vapid_subject });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, te.encode(unsigned)));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${c.push_vapid_public}`;
}

async function deliver(sub: Sub, text: string, urgent: boolean): Promise<number> {
  try {
    const r = await fetch(sub.endpoint, { method: 'POST', body: await encrypt(sub, text), headers: {
      Authorization: await vapid(sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      TTL: '86400', Urgency: urgent ? 'high' : 'normal' } });
    return r.status;
  } catch { return 0; }
}

export async function handler(req: Request): Promise<Response> {
  let key = '';
  try { key = (await config()).push_hook_secret || ''; } catch { conf = null; return new Response('not set up', { status: 503 }); }
  if (req.method !== 'POST' || !key || req.headers.get('x-push-key') !== key) return new Response('no', { status: 401 });
  let data: { subs?: Sub[]; msg?: Msg };
  try { data = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
  const subs = (data.subs || []).filter(s => typeof s?.endpoint === 'string' && s.endpoint.startsWith('https://')).slice(0, 500);
  const m = data.msg; if (!m || !subs.length) return new Response('nothing', { status: 200 });
  const text = JSON.stringify({ title: String(m.title).slice(0, 120), body: String(m.body).slice(0, 240), tag: String(m.tag).slice(0, 80), route: String(m.route).slice(0, 200), kind: m.kind === 'dm' ? 'dm' : 'ch', id: String(m.id).slice(0, 40) });
  const codes = await Promise.all(subs.map(s => deliver(s, text, m.kind === 'dm')));
  const gone = subs.filter((_, i) => codes[i] === 404 || codes[i] === 410).map(s => s.endpoint);
  if (gone.length && env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY')) {
    const list = gone.map(e => '"' + e.replace(/"/g, '') + '"').join(',');
    await fetch(`${env('SUPABASE_URL')}/rest/v1/push_subs?endpoint=in.(${encodeURIComponent(list)})`, { method: 'DELETE',
      headers: svc() }).catch(() => {});
  }
  return Response.json({ sent: codes.filter(c => c >= 200 && c < 300).length, gone: gone.length, failed: codes.filter(c => !(c >= 200 && c < 300) && c !== 404 && c !== 410).length });
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
