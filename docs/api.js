const config = window.REX_CONFIG ?? {};
let root = '';
let key = '';
try {
  const url = new URL(config.url);
  if (url.protocol === 'https:' && url.origin === url.href.replace(/\/$/,'') &&
      config.publishableKey?.startsWith('sb_publishable_')) {
    root = url.origin;
    key = config.publishableKey;
  }
} catch {}
export const configured = Boolean(root && key);
const storeKey = 'carnet-rex-session-v1:' + root;
let session = null;
try { session = configured ? JSON.parse(sessionStorage.getItem(storeKey) || 'null') : null; } catch {}
let refreshing;
let generation = 0;
export const user = () => session?.user ?? null;
function keep(value) {
  session = value;
  try {
    if (value) sessionStorage.setItem(storeKey, JSON.stringify(value));
    else sessionStorage.removeItem(storeKey);
  } catch {}
}
async function request(path, {body, token, method = 'POST'} = {}) {
  const headers = {apikey:key,'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(root + path,{
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout?.(20000)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const err = Error(result?.message || result?.msg || result?.error_description || 'Le serveur n’a pas accepté la demande.');
    err.status = response.status;
    throw err;
  }
  return result;
}
export async function login(email,password) {
  const attempt = ++generation;
  const data = await request('/auth/v1/token?grant_type=password',{body:{email,password}});
  if (attempt !== generation) throw Error('Connexion interrompue.');
  keep(data);
}
async function accessToken() {
  if (!session) throw Error('Connecte-toi pour ouvrir le carnet.');
  if (Date.now() / 1000 < session.expires_at - 45) return session.access_token;
  if (!refreshing) {
    const attempt = generation;
    refreshing = request('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:session.refresh_token}})
      .then(data => {
        if (attempt !== generation) throw Error('Session fermée.');
        keep(data);
        return data.access_token;
      })
      .catch(error => {
        if (attempt === generation && (error.status === 400 || error.status === 401)) keep(null);
        throw error;
      }).finally(() => { refreshing = null; });
  }
  return refreshing;
}
export async function logout() {
  const token = session?.access_token;
  generation++;
  keep(null);
  if (token) await request('/auth/v1/logout?scope=local',{token}).catch(() => {});
}
export async function rpc(name,body = {}) {
  return request('/rest/v1/rpc/' + name,{token:await accessToken(),body});
}
