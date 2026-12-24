const API = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const AUTH_URL = "https://accounts.spotify.com/authorize";
const TOKEN_KEY = "jv_spotify_token";
const PKCE_KEY = "jv_spotify_pkce";
const CLIENT_KEY = "jv_spotify_client_id";

export const SCOPES = [
  "user-read-private",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-library-read",
  "user-top-read",
  "user-read-recently-played",
  "playlist-modify-private",
  "playlist-modify-public"
];

export const getClientId = () => localStorage.getItem(CLIENT_KEY) || "";
export const setClientId = (id) => localStorage.setItem(CLIENT_KEY, id.trim());
export const getRedirectUri = () => `${window.location.origin}/`;
export const getToken = () => {
  try {
    return JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null");
  } catch {
    return null;
  }
};

const encode = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function digest(value) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
}

export async function connectSpotify() {
  const clientId = getClientId();
  if (!clientId) throw new Error("Informe o Client ID do seu aplicativo Spotify.");

  const verifier = encode(crypto.getRandomValues(new Uint8Array(64)));
  const state = encode(crypto.getRandomValues(new Uint8Array(24)));
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state }));
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: getRedirectUri(),
    scope: SCOPES.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: encode(await digest(verifier))
  });
  window.location.assign(`${AUTH_URL}?${params}`);
}

export async function completeSpotifyLogin() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  if (!code && !params.has("error")) return false;
  if (params.has("error")) throw new Error(`O Spotify recusou a conexão: ${params.get("error_description") || params.get("error")}`);

  const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) || "null");
  if (!saved || params.get("state") !== saved.state) throw new Error("Não foi possível validar a resposta de autenticação. Tente conectar novamente.");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: getClientId(),
      grant_type: "authorization_code",
      code,
      redirect_uri: getRedirectUri(),
      code_verifier: saved.verifier
    })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error_description || "Não foi possível concluir o login do Spotify.");
  storeToken(payload);
  sessionStorage.removeItem(PKCE_KEY);
  history.replaceState({}, "", window.location.pathname);
  return true;
}

function storeToken(payload, existing = {}) {
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || existing.refreshToken,
    expiresAt: Date.now() + payload.expires_in * 1000,
    scope: payload.scope || existing.scope || ""
  }));
}

async function refreshToken(token) {
  if (!token.refreshToken) {
    sessionStorage.removeItem(TOKEN_KEY);
    throw new Error("Sua sessão expirou. Conecte sua conta Spotify novamente.");
  }
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: getClientId(),
      grant_type: "refresh_token",
      refresh_token: token.refreshToken
    })
  });
  const payload = await response.json();
  if (!response.ok) {
    sessionStorage.removeItem(TOKEN_KEY);
    throw new Error("Sua sessão Spotify expirou. Conecte novamente para continuar.");
  }
  storeToken(payload, token);
  return getToken();
}

async function authorizedToken() {
  let token = getToken();
  if (!token) throw new Error("Conecte sua conta Spotify para acessar seus dados.");
  if (Date.now() > token.expiresAt - 60_000) token = await refreshToken(token);
  return token;
}

export async function api(path, options = {}, retry = true) {
  const token = await authorizedToken();
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });
  if (response.status === 401 && retry) {
    await refreshToken(token);
    return api(path, options, false);
  }
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.error?.message || payload.error_description;
    if (response.status === 403) throw new Error(detail || "O Spotify não autorizou esta ação. Confira as permissões e o acesso do seu aplicativo.");
    if (response.status === 429) throw new Error(`Limite temporário da Spotify API. Tente novamente${response.headers.get("Retry-After") ? ` em ${response.headers.get("Retry-After")} segundos` : " mais tarde"}.`);
    throw new Error(detail || `A Spotify API respondeu com erro (${response.status}).`);
  }
  return payload;
}

export async function allItems(path) {
  const items = [];
  let page = await api(path);
  while (page) {
    items.push(...(page.items || []));
    if (!page.next) break;
    const next = new URL(page.next);
    if (next.origin !== "https://api.spotify.com" || !next.pathname.startsWith("/v1/")) {
      throw new Error("A Spotify API retornou um endereço de paginação inválido.");
    }
    page = await api(`${next.pathname.slice(3)}${next.search}`);
  }
  return items;
}

export function disconnectSpotify() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(PKCE_KEY);
}

export function search(query, type) {
  const params = new URLSearchParams({ q: query, type, limit: "12" });
  return api(`/search?${params}`);
}

export async function assistantRecommendations(context) {
  const endpoint = window.JV_CONFIG?.assistantApiUrl?.trim();
  if (!endpoint) throw new Error("Configure assistantApiUrl em config.js para ativar a integração de IA.");
  const url = new URL(endpoint, window.location.origin);
  if (url.protocol !== "https:" && url.origin !== window.location.origin) {
    throw new Error("O serviço de IA precisa usar HTTPS (ou a mesma origem) para receber seus dados.");
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task: "music-recommendations", context })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `O serviço de IA respondeu com erro (${response.status}).`);
  if (!Array.isArray(payload.recommendations)) throw new Error("A resposta do serviço de IA precisa conter recommendations como uma lista.");
  return payload.recommendations;
}
