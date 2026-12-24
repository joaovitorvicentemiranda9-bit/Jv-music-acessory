import {
  allItems, api, assistantRecommendations, completeSpotifyLogin, connectSpotify, disconnectSpotify,
  getClientId, getRedirectUri, getToken, search, setClientId
} from "./spotify.js";

const app = document.querySelector("#app");
const toast = document.querySelector("#toast");
const icons = {
  home: "⌂", playlist: "▤", library: "♡", artist: "♬", history: "◷", search: "⌕", organize: "✳", assistant: "✧"
};
const navItems = [
  ["overview", "Visão geral", "home"], ["playlists", "Playlists", "playlist"], ["library", "Sua biblioteca", "library"],
  ["artists", "Artistas favoritos", "artist"], ["history", "Reproduções recentes", "history"],
  ["search", "Pesquisar", "search"], ["organize", "Organizar", "organize"], ["assistant", "Assistente IA", "assistant"]
];
const state = {
  page: "overview", profile: null, playlists: [], savedTracks: [], topArtists: [], recent: [],
  searchResults: null, searchType: "track", searchQuery: "", selectedPlaylist: null,
  loading: false, error: "", notice: "", assistantRecommendations: []
};
let toastTimer;

const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const image = (images, fallback = "♫") => images?.[0]?.url
  ? `<img src="${esc(images[0].url)}" alt="" loading="lazy">`
  : `<span class="cover-fallback">${fallback}</span>`;
const trackArtist = (track) => (track.artists || []).map((artist) => artist.name).join(", ");
const duration = (ms = 0) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const token = () => Boolean(getToken());
const toastMessage = (message) => {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
};
const icon = (name) => `<span class="nav-icon" aria-hidden="true">${icons[name] || "♪"}</span>`;

async function safeRequest(request, fallback = null) {
  try {
    return await request();
  } catch (error) {
    toastMessage(error.message);
    return fallback;
  }
}

async function loadData() {
  if (!token()) return;
  state.loading = true;
  render();
  const [profile, playlists, saved, artists, recent] = await Promise.allSettled([
    api("/me"), allItems("/me/playlists?limit=50"), allItems("/me/tracks?limit=50"),
    allItems("/me/top/artists?limit=50&time_range=medium_term"), allItems("/me/player/recently-played?limit=50")
  ]);
  state.profile = profile.status === "fulfilled" ? profile.value : state.profile;
  state.playlists = playlists.status === "fulfilled" ? playlists.value : [];
  state.savedTracks = saved.status === "fulfilled" ? saved.value.map((item) => item.track).filter(Boolean) : [];
  state.topArtists = artists.status === "fulfilled" ? artists.value : [];
  state.recent = recent.status === "fulfilled" ? recent.value : [];
  const failed = [profile, playlists, saved, artists, recent].find((item) => item.status === "rejected");
  if (failed) state.error = failed.reason.message;
  state.loading = false;
  render();
}

function header(title, subtitle, action = "") {
  return `<div class="page-heading"><div><p class="eyebrow">SEU ESPAÇO MUSICAL</p><h1>${title}</h1><p class="muted">${subtitle}</p></div>${action}</div>`;
}

function connectPage() {
  const redirect = getRedirectUri();
  return `<main class="connect-screen">
    <div class="connect-top"><a class="brand" href="#"><span class="brand-mark">JV</span><span>JV <b>Music Assistant</b></span></a><span class="privacy-pill"><span class="green-dot"></span> Conexão segura com Spotify</span></div>
    <div class="connect-content">
      <div class="connect-copy"><p class="eyebrow"><span class="green-dot"></span> SUA MÚSICA, COM MAIS CONTEXTO</p>
        <h1>Conheça melhor<br>o seu <span>universo musical.</span></h1>
        <p>Conecte sua conta para explorar sua biblioteca, organizar playlists e descobrir novos caminhos para ouvir.</p>
        <div class="connect-benefits"><span>✦ Seus dados ficam no seu dispositivo</span><span>✦ Você controla o acesso a qualquer momento</span></div>
      </div>
      <section class="connect-card"><div class="spotify-mark">◉</div><h2>Conecte seu Spotify</h2>
        <p>Entre com o Spotify. O JV Music Assistant nunca pede nem armazena sua senha.</p>
        <label for="client-id">Client ID do aplicativo Spotify</label>
        <input id="client-id" value="${esc(getClientId())}" placeholder="Cole aqui seu Client ID" autocomplete="off" spellcheck="false">
        <div class="redirect-box"><span>Redirect URI deste app</span><code>${esc(redirect)}</code></div>
        <button class="button button-green button-full" data-action="connect">Conectar com Spotify <span>↗</span></button>
        <p class="fine-print">A autenticação usa OAuth 2.0 com PKCE. Tokens são mantidos apenas nesta sessão do navegador.</p>
        ${state.error ? `<p class="inline-error">${esc(state.error)}</p>` : ""}
      </section>
    </div>
    <footer class="connect-footer">JV MUSIC ASSISTANT <span>·</span> Uma experiência pessoal, com a tecnologia oficial do Spotify</footer>
  </main>`;
}

function shell(content) {
  const name = state.profile?.display_name || "Ouvinte";
  return `<div class="app-shell">
    <aside class="sidebar">
      <a class="brand" href="#" data-page="overview"><span class="brand-mark">JV</span><span>JV <b>Music Assistant</b></span></a>
      <div class="side-label">MENU</div>
      <nav>${navItems.map(([id, label, glyph]) => `<button class="nav-item ${state.page === id ? "active" : ""}" data-page="${id}">${icon(glyph)}<span>${label}</span>${id === "assistant" ? `<span class="new-badge">BETA</span>` : ""}</button>`).join("")}</nav>
      <div class="sidebar-bottom"><div class="sidebar-profile">${image(state.profile?.images, "♪")}<div><b>${esc(name)}</b><span>Conectado ao Spotify</span></div><button class="icon-button" title="Desconectar" data-action="disconnect">↪</button></div><p>Seus dados são carregados diretamente do Spotify.</p></div>
    </aside>
    <main class="main-content"><header class="mobile-header"><a class="brand" href="#" data-page="overview"><span class="brand-mark">JV</span><span>JV <b>Music Assistant</b></span></a><button class="icon-button" data-action="disconnect" aria-label="Desconectar">↪</button></header>
      <div class="topbar"><div class="breadcrumb">Seu espaço <span>/</span> ${esc(navItems.find(([id]) => id === state.page)?.[1] || "Início")}</div><div class="top-user">${image(state.profile?.images, "♪")}<span>${esc(name)}</span></div></div>
      <div class="page-wrap">${state.error ? `<div class="alert" role="alert">${esc(state.error)} <button data-action="dismiss-error" aria-label="Fechar">×</button></div>` : ""}${state.loading ? `<div class="loading"><span class="spinner"></span> Atualizando sua música…</div>` : content}</div>
    </main>
    <nav class="mobile-nav">${navItems.slice(0, 5).map(([id, label, glyph]) => `<button class="${state.page === id ? "active" : ""}" data-page="${id}">${icon(glyph)}<span>${label.split(" ")[0]}</span></button>`).join("")}</nav>
  </div>`;
}

function trackRows(tracks, { showAlbum = true, playlistId = null, saved = false } = {}) {
  if (!tracks?.length) return `<div class="empty-state"><span>♫</span><h3>Nada por aqui ainda</h3><p>Suas músicas aparecerão aqui quando o Spotify tiver dados para mostrar.</p></div>`;
  return `<div class="track-list"><div class="track-head"><span>#</span><span>FAIXA</span>${showAlbum ? "<span>ÁLBUM</span>" : ""}<span>ADICIONADA</span><span></span></div>${tracks.map((track, i) => {
    const trackId = track.id || track.uri?.split(":").at(-1);
    return `<div class="track-row"><span class="track-index">${String(i + 1).padStart(2, "0")}</span><div class="track-title">${image(track.album?.images)}<div><b>${esc(track.name)}</b><span>${esc(trackArtist(track) || "Artista desconhecido")}</span></div></div>${showAlbum ? `<span class="track-album">${esc(track.album?.name || "—")}</span>` : ""}<span class="track-date">${track.added_at ? new Date(track.added_at).toLocaleDateString("pt-BR") : duration(track.duration_ms)}</span><button class="icon-button row-action" title="${playlistId ? "Remover da playlist" : saved ? "Remover da biblioteca" : "Adicionar à playlist"}" data-action="${playlistId ? "remove-track" : saved ? "remove-saved" : "choose-playlist"}" data-id="${esc(trackId)}" ${playlistId ? `data-playlist="${esc(playlistId)}"` : ""}>${playlistId || saved ? "−" : "+"}</button></div>`;
  }).join("")}</div>`;
}

function playlistCards() {
  if (!state.playlists.length) return `<div class="empty-state"><span>▤</span><h3>Suas playlists vão aparecer aqui</h3><p>Crie sua primeira playlist para começar.</p><button class="button button-green" data-action="create-playlist">Criar playlist</button></div>`;
  return `<div class="playlist-grid">${state.playlists.map((playlist) => `<button class="playlist-card" data-action="open-playlist" data-id="${esc(playlist.id)}">${image(playlist.images)}<div class="playlist-card-info"><b>${esc(playlist.name)}</b><span>${playlist.tracks?.total ?? 0} faixas ${playlist.owner?.display_name ? `· ${esc(playlist.owner.display_name)}` : ""}</span></div><span class="play-circle">↗</span></button>`).join("")}</div>`;
}

function overview() {
  const firstName = state.profile?.display_name?.split(" ")[0] || "aí";
  return `${header(`Bom te ver, ${esc(firstName)} <span class="wave">✦</span>`, "Uma visão pessoal do que anda tocando na sua vida.")
    }<section class="welcome-banner"><div><p class="eyebrow">SEU UNIVERSO EM UM SÓ LUGAR</p><h2>Deixe a curiosidade<br>escolher a próxima faixa.</h2><button class="button button-light" data-page="search">Explorar músicas <span>↗</span></button></div><div class="banner-orbit"><div class="orbit-disc">♫</div><i></i><i></i><i></i></div></section>
    <section class="stats-grid"><div class="stat-card"><span>PLAYLISTS</span><b>${state.playlists.length}</b><small>na sua coleção</small><span class="stat-icon">▤</span></div><div class="stat-card"><span>FAIXAS SALVAS</span><b>${state.savedTracks.length}</b><small>na sua biblioteca</small><span class="stat-icon">♡</span></div><div class="stat-card"><span>ARTISTAS FAVORITOS</span><b>${state.topArtists.length}</b><small>no seu top recente</small><span class="stat-icon">♬</span></div></section>
    <section class="section-block"><div class="section-heading"><div><h2>Ouvidas recentemente</h2><p>Um gostinho do que tem feito companhia.</p></div><button class="text-button" data-page="history">Ver histórico <span>→</span></button></div>${trackRows(state.recent.slice(0, 5).map((item) => item.track), { showAlbum: false })}</section>
    <section class="section-block"><div class="section-heading"><div><h2>Artistas que você curte</h2><p>Baseado nos seus artistas mais ouvidos no Spotify.</p></div><button class="text-button" data-page="artists">Ver todos <span>→</span></button></div>${artistGrid(state.topArtists.slice(0, 5))}</section>`;
}

function artistGrid(artists) {
  if (!artists.length) return `<div class="empty-state compact"><p>Não há artistas para exibir. O Spotify pode não ter dados suficientes ou a permissão necessária.</p></div>`;
  return `<div class="artist-grid">${artists.map((artist) => `<article class="artist-card">${image(artist.images)}<b>${esc(artist.name)}</b><span>${(artist.genres || []).slice(0, 2).map(esc).join(" · ") || "Artista"}</span></article>`).join("")}</div>`;
}

function playlistsPage() {
  if (state.selectedPlaylist) {
    const playlist = state.playlists.find((item) => item.id === state.selectedPlaylist);
    return `${header(`<button class="back-button" data-action="back-playlists">← Playlists</button>${esc(playlist?.name || "Playlist")}`, `${playlist?.tracks?.total || 0} faixas · ${esc(playlist?.description || "Sua playlist do Spotify")}`, `<button class="button button-outline" data-action="refresh">Atualizar</button>`)
      }<div id="playlist-tracks" class="playlist-detail">${trackRows(state.selectedPlaylistTracks || [], { playlistId: state.selectedPlaylist })}</div>`;
  }
  return `${header("Suas playlists", "Todas as playlists da sua conta Spotify.", `<button class="button button-green" data-action="create-playlist">＋ Criar playlist</button>`)}${playlistCards()}`;
}

function libraryPage() {
  return `${header("Sua biblioteca", "Músicas que você salvou no Spotify.", `<span class="count-pill">${state.savedTracks.length} faixas</span>`)}${trackRows(state.savedTracks, { saved: true })}`;
}

function artistsPage() {
  return `${header("Artistas favoritos", "Seus artistas mais ouvidos no período médio do Spotify.", `<span class="count-pill">${state.topArtists.length} artistas</span>`)}<p class="info-note">O ranking é fornecido pelo Spotify e pode variar conforme o período e a atividade da sua conta.</p>${artistGrid(state.topArtists)}`;
}

function historyPage() {
  return `${header("Reproduções recentes", "O histórico disponível pela Spotify Web API.", `<span class="count-pill">${state.recent.length} reproduções</span>`)}<p class="info-note">O Spotify disponibiliza uma janela limitada de reproduções recentes; isto não é um histórico completo de toda a conta.</p>${trackRows(state.recent.map((item) => ({ ...item.track, added_at: item.played_at })), { showAlbum: true })}`;
}

function searchPage() {
  const resultKey = `${state.searchType}s`;
  const results = state.searchResults?.[resultKey]?.items || [];
  let resultView = "";
  if (state.searchResults) {
    if (state.searchType === "track") resultView = trackRows(results, { showAlbum: true });
    else if (!results.length) resultView = `<div class="empty-state"><p>Nenhum resultado encontrado.</p></div>`;
    else resultView = `<div class="result-grid">${results.map((item) => `<article class="result-card">${image(item.images || item.album?.images)}<span class="eyebrow">${state.searchType === "album" ? "ÁLBUM" : "ARTISTA"}</span><b>${esc(item.name)}</b><span>${esc(item.artists?.map((artist) => artist.name).join(", ") || item.genres?.slice(0, 2).join(", ") || "Spotify")}</span>${state.searchType === "track" ? "" : `<a class="spotify-link" href="${esc(item.external_urls?.spotify || "#")}" target="_blank" rel="noopener noreferrer">Abrir no Spotify ↗</a>`}</article>`).join("")}</div>`;
  }
  return `${header("Pesquisar", "Encontre músicas, álbuns e artistas no catálogo do Spotify.")}<form class="search-form" id="search-form"><span>⌕</span><input name="query" value="${esc(state.searchQuery)}" placeholder="O que você quer ouvir?" aria-label="Pesquisar no Spotify"><button class="button button-green" type="submit">Pesquisar</button></form>
    <div class="filter-pills">${[["track", "Músicas"], ["album", "Álbuns"], ["artist", "Artistas"]].map(([value, label]) => `<button class="filter-pill ${state.searchType === value ? "selected" : ""}" data-action="search-type" data-type="${value}">${label}</button>`).join("")}</div>${resultView}`;
}

function organizePage() {
  const genres = [...new Set(state.topArtists.flatMap((artist) => artist.genres || []))].slice(0, 60);
  const selected = document.querySelector("#genre-filter")?.value || "";
  const selectedArtist = document.querySelector("#artist-filter")?.value || "";
  const artistsById = new Map(state.topArtists.map((artist) => [artist.id, artist]));
  const matches = state.savedTracks.filter((track) => track.artists?.some((artist) => {
    const top = artistsById.get(artist.id);
    return top?.genres?.some((genre) => genre === selected);
  }));
  const artistTracks = state.savedTracks.filter((track) => track.artists?.some((artist) => artist.id === selectedArtist));
  const options = genres.map((genre) => `<option value="${esc(genre)}" ${genre === selected ? "selected" : ""}>${esc(genre)}</option>`).join("");
  const artistOptions = state.topArtists.map((artist) => `<option value="${esc(artist.id)}" ${artist.id === selectedArtist ? "selected" : ""}>${esc(artist.name)}</option>`).join("");
  return `${header("Organize sua música", "Crie playlists a partir das faixas salvas e dos metadados de artistas do Spotify.")}<div class="organize-layout"><section class="organize-card"><span class="organize-icon">✳</span><h2>Por gênero ou estilo</h2><p>Os gêneros são metadados fornecidos pelo Spotify para artistas. Nem todos os artistas têm gêneros disponíveis.</p><label for="genre-filter">Escolha um gênero / estilo</label><select id="genre-filter"><option value="">Selecione um gênero…</option>${options}</select>${selected ? `<p class="match-count">${matches.length} faixas salvas correspondem ao gênero.</p><button class="button button-green button-full" data-action="create-genre-playlist" data-genre="${esc(selected)}" ${matches.length ? "" : "disabled"}>Criar playlist de ${esc(selected)}</button>` : ""}</section>
      <section class="organize-card"><span class="organize-icon">♫</span><h2>Por artista</h2><p>Monte uma playlist com as faixas salvas de um dos seus artistas mais ouvidos.</p><label for="artist-filter">Escolha um artista</label><select id="artist-filter"><option value="">Selecione um artista…</option>${artistOptions}</select>${selectedArtist ? `<p class="match-count">${artistTracks.length} faixas salvas correspondem ao artista.</p><button class="button button-green button-full" data-action="create-artist-playlist" data-artist="${esc(selectedArtist)}" ${artistTracks.length ? "" : "disabled"}>Criar playlist do artista</button>` : ""}</section></div>
      <p class="info-note organize-note">A API não classifica músicas por humor nem fornece atributos de áudio nesta integração. “Estilo” usa somente os gêneros que o Spotify atribui aos artistas.</p>
      <div class="organize-card organize-explainer"><h2>Descubra outros artistas</h2><p>Pesquise no catálogo Spotify e adicione faixas aos seus playlists.</p><button class="button button-outline" data-page="search">Pesquisar músicas <span>↗</span></button></div>
    <section class="section-block">${header("Gêneros encontrados", `${genres.length} gêneros presentes nos seus artistas favoritos.`)}<div class="genre-cloud">${genres.map((genre) => `<button class="genre-chip" data-action="select-genre" data-genre="${esc(genre)}">${esc(genre)}</button>`).join("") || `<span class="muted">O Spotify ainda não disponibilizou gêneros para seus artistas favoritos.</span>`}</div></section>`;
}

function assistantPage() {
  const endpoint = window.JV_CONFIG?.assistantApiUrl?.trim();
  return `${header("Seu assistente musical", "Uma ponte entre seus gostos e novas descobertas.")}<div class="assistant-hero"><span class="assistant-spark">✧</span><p class="eyebrow">RECOMENDAÇÕES COM CONTEXTO</p><h2>O próximo som que<br><span>combina com você.</span></h2><p>Quando um endpoint de IA estiver configurado, ele poderá usar seu top de artistas e reproduções recentes para sugerir buscas no catálogo Spotify.</p>
    <label class="consent-check"><input id="assistant-consent" type="checkbox"><span>Entendo que, ao pedir recomendações, um resumo dos meus dados musicais será enviado ao serviço configurado.</span></label>
    <button class="button button-green" data-action="ask-assistant" ${endpoint ? "" : "disabled"}>✧ Pedir recomendações</button>
    ${!endpoint ? `<div class="setup-hint">O assistente ainda não está conectado. Configure <code>assistantApiUrl</code> em <code>config.js</code> para ativar.</div>` : ""}
    ${state.assistantRecommendations.length ? `<div class="recommendations">${state.assistantRecommendations.map((item) => `<article><b>${esc(item.title || item.name || "Sugestão")}</b><p>${esc(item.reason || "")}</p>${item.query ? `<button class="text-button" data-action="assistant-search" data-query="${esc(item.query)}">Buscar “${esc(item.query)}” no Spotify →</button>` : ""}</article>`).join("")}</div>` : ""}
    </div><p class="info-note">A Spotify Web API não gera recomendações de IA nesta aplicação. As sugestões vêm do seu serviço configurado; as buscas e alterações de biblioteca continuam sendo feitas pela API oficial do Spotify.</p>`;
}

function createDialog() {
  return `<dialog id="playlist-dialog" class="modal"><form method="dialog" class="modal-close-form"><button class="icon-button" aria-label="Fechar">×</button></form><p class="eyebrow">NOVA COLEÇÃO</p><h2>Criar playlist</h2><p>Ela será privada por padrão. Você pode mudar isso depois no Spotify.</p><form id="create-playlist-form"><label>Nome da playlist<input name="name" required maxlength="100" placeholder="Ex.: Noites tranquilas"></label><label>Descrição (opcional)<textarea name="description" maxlength="300" rows="3" placeholder="Uma pequena descrição"></textarea></label><label class="checkbox-label"><input type="checkbox" name="public"> Tornar playlist pública</label><div class="modal-actions"><button class="button button-outline" type="button" data-action="close-dialog">Cancelar</button><button class="button button-green" type="submit">Criar playlist</button></div></form></dialog>`;
}

function render() {
  if (!token()) {
    app.innerHTML = `${connectPage()}${createDialog()}`;
    return;
  }
  const pages = {
    overview, playlists: playlistsPage, library: libraryPage, artists: artistsPage,
    history: historyPage, search: searchPage, organize: organizePage, assistant: assistantPage
  };
  app.innerHTML = `${shell((pages[state.page] || overview)())}${createDialog()}`;
}

async function openPlaylist(id) {
  state.selectedPlaylist = id;
  const playlist = state.playlists.find((item) => item.id === id);
  state.selectedPlaylistTracks = [];
  render();
  const data = await safeRequest(() => api(`/playlists/${encodeURIComponent(id)}/items?limit=100`));
  if (data) state.selectedPlaylistTracks = data.items?.map((item) => item.track).filter(Boolean) || [];
  render();
}

function createPlaylistDialog() {
  document.querySelector("#playlist-dialog")?.showModal();
}

async function createPlaylist(name, description = "", isPublic = false, initialTracks = []) {
  if (!state.profile?.id) await loadData();
  const playlist = await api("/me/playlists", {
    method: "POST",
    body: JSON.stringify({ name, description, public: isPublic })
  });
  if (initialTracks.length) {
    await api(`/playlists/${encodeURIComponent(playlist.id)}/items`, {
      method: "POST",
      body: JSON.stringify({ uris: initialTracks.map((track) => track.uri) })
    });
  }
  state.selectedPlaylist = null;
  await loadData();
  toastMessage("Playlist criada com sucesso.");
}

document.addEventListener("click", async (event) => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    state.page = pageButton.dataset.page;
    state.selectedPlaylist = null;
    render();
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id, type, genre } = button.dataset;
  if (action === "connect") {
    const input = document.querySelector("#client-id");
    setClientId(input?.value || "");
    try { await connectSpotify(); } catch (error) { state.error = error.message; render(); }
  } else if (action === "disconnect") {
    disconnectSpotify(); state.profile = null; state.error = ""; state.page = "overview"; render();
  } else if (action === "dismiss-error") {
    state.error = ""; render();
  } else if (action === "create-playlist") {
    createPlaylistDialog();
  } else if (action === "close-dialog") {
    document.querySelector("#playlist-dialog")?.close();
  } else if (action === "open-playlist") {
    await openPlaylist(id);
  } else if (action === "back-playlists") {
    state.selectedPlaylist = null; render();
  } else if (action === "refresh") {
    await openPlaylist(state.selectedPlaylist);
  } else if (action === "remove-track") {
    const playlistId = button.dataset.playlist;
    const track = state.selectedPlaylistTracks?.find((item) => item.id === id);
    const result = await safeRequest(() => api(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      method: "DELETE", body: JSON.stringify({ tracks: [{ uri: track?.uri || `spotify:track:${id}` }] })
    }), false);
    if (result !== false) { await openPlaylist(playlistId); toastMessage("Faixa removida da playlist."); }
  } else if (action === "remove-saved") {
    const result = await safeRequest(() => api("/me/tracks", { method: "DELETE", body: JSON.stringify({ ids: [id] }) }), false);
    if (result !== false) {
      state.savedTracks = state.savedTracks.filter((track) => track.id !== id);
      render(); toastMessage("Faixa removida da biblioteca.");
    }
  } else if (action === "choose-playlist") {
    if (!state.playlists.length) { toastMessage("Crie uma playlist primeiro."); return; }
    const chosen = window.prompt(`Digite o número da playlist:\n${state.playlists.map((item, index) => `${index + 1}. ${item.name}`).join("\n")}`);
    const index = Number(chosen) - 1;
    if (chosen && state.playlists[index]) {
      const track = state.searchResults?.tracks?.items?.find((item) => item.id === id);
      if (track) {
        const result = await safeRequest(() => api(`/playlists/${encodeURIComponent(state.playlists[index].id)}/items`, { method: "POST", body: JSON.stringify({ uris: [track.uri] }) }), false);
        if (result !== false) toastMessage("Faixa adicionada à playlist.");
      }
    }
  } else if (action === "search-type") {
    state.searchType = type; render();
  } else if (action === "select-genre") {
    state.page = "organize"; render();
    const select = document.querySelector("#genre-filter");
    if (select) { select.value = genre; select.dispatchEvent(new Event("change")); }
  } else if (action === "create-genre-playlist") {
    const artists = new Map(state.topArtists.map((artist) => [artist.id, artist]));
    const tracks = state.savedTracks.filter((track) => track.artists?.some((artist) => artists.get(artist.id)?.genres?.includes(genre)));
    if (tracks.length) await safeRequest(() => createPlaylist(`${genre} · JV Music`, `Playlist criada a partir de músicas salvas com artistas associados a ${genre}.`, false, tracks));
  } else if (action === "create-artist-playlist") {
    const artist = state.topArtists.find((item) => item.id === button.dataset.artist);
    const tracks = state.savedTracks.filter((track) => track.artists?.some((item) => item.id === artist?.id));
    if (artist && tracks.length) await safeRequest(() => createPlaylist(`${artist.name} · JV Music`, `Músicas salvas de ${artist.name}.`, false, tracks));
  } else if (action === "ask-assistant") {
    if (!document.querySelector("#assistant-consent")?.checked) { toastMessage("Confirme o envio dos seus dados musicais antes de continuar."); return; }
    const recs = await safeRequest(() => assistantRecommendations({
      topArtists: state.topArtists.slice(0, 10).map(({ name, genres }) => ({ name, genres })),
      recentTracks: state.recent.slice(0, 10).map(({ track }) => ({ name: track.name, artists: trackArtist(track) }))
    }), []);
    if (recs) { state.assistantRecommendations = recs; render(); }
  } else if (action === "assistant-search") {
    state.page = "search"; state.searchType = "track"; state.searchQuery = button.dataset.query || ""; render();
    await runSearch(state.searchQuery);
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id === "create-playlist-form") {
    event.preventDefault();
    const form = new FormData(event.target);
    const name = String(form.get("name") || "").trim();
    const description = String(form.get("description") || "").trim();
    const result = await safeRequest(() => createPlaylist(name, description, form.has("public")), false);
    if (result !== false) document.querySelector("#playlist-dialog")?.close();
  } else if (event.target.id === "search-form") {
    event.preventDefault();
    state.searchQuery = new FormData(event.target).get("query")?.toString().trim() || "";
    await runSearch(state.searchQuery);
  }
});

document.addEventListener("change", (event) => {
  if (["genre-filter", "artist-filter"].includes(event.target.id)) render();
});

async function runSearch(query) {
  if (!query) { state.searchResults = null; render(); return; }
  state.loading = true; render();
  const data = await safeRequest(() => search(query, state.searchType));
  state.searchResults = data;
  state.loading = false;
  render();
}

async function start() {
  try {
    await completeSpotifyLogin();
    if (token()) await loadData();
  } catch (error) {
    state.error = error.message;
    render();
  }
  render();
}

start();
