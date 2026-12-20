/* ===========================================================================
   Rumo à SEFAZ — Nuvem (Google Drive, pasta oculta "appDataFolder")
   ---------------------------------------------------------------------------
   - Os dados continuam salvos PRIMEIRO no aparelho (localStorage). A nuvem é
     uma cópia que o app busca/envia; sem internet nada trava.
   - O app só enxerga a pasta oculta dele no Drive da usuária (escopo
     drive.appdata), nunca os outros arquivos dela.
   - Junção em 3 vias: compara o aparelho e a nuvem com a última versão
     sincronizada ("base"). Quem mudou, vale; se os dois mudaram o mesmo item,
     vale o mais recente. Itens apagados num lado continuam apagados.
   - Sem servidor, o Google libera o acesso por ~1 hora; renovar exige um toque
     (o indicador mostra "tocar pra sincronizar").
   =========================================================================== */
(function () {
  // ID do cliente OAuth (Google Cloud → Credenciais → ID do cliente Web).
  // Não é segredo: só funciona nos endereços autorizados no console.
  let CLIENT_ID = "";

  const ESCOPO = "https://www.googleapis.com/auth/drive.appdata";
  const META_KEY = "rumo_nuvem_meta";
  const BASE_KEY = "rumo_nuvem_base";
  const SEGURANCA_KEY = "rumo_nuvem_seguranca";
  const ARQ = "estado.json";
  const PREFIXO_VERSAO = "versao-";
  const MAX_VERSOES = 7;
  const API = "https://www.googleapis.com/drive/v3";
  const UP = "https://www.googleapis.com/upload/drive/v3";
  const PERFIL_LOCAL = ["timer", "capaVista", "ultimoBackup"]; // ficam só no aparelho

  const R = () => window.RUMO; // ponte com o app.js
  const J = JSON.stringify;

  /* --------------------------- meta (por aparelho) ------------------------- */
  function lerJSON(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function gravarJSON(k, v) { try { localStorage.setItem(k, J(v)); } catch (e) { console.warn("nuvem: sem espaço", e); } }
  let meta = lerJSON(META_KEY) || {};
  function salvarMeta() { gravarJSON(META_KEY, meta); }
  function lerBase() { return lerJSON(BASE_KEY); }
  function salvarBase(b) { gravarJSON(BASE_KEY, b); }
  function tokenValido() { return !!(meta.token && meta.exp && meta.exp > Date.now() + 60000); }
  function hojeISO() { return window.SEFAZ.hojeISO(); }

  /* --------------------------- estado "limpo" ------------------------------ */
  // o que vai pra nuvem: tudo, menos o que é do aparelho (cronômetro, capa vista
  // hoje, data do último backup baixado) e o carimbo de alteração
  function limpo(est) {
    const c = JSON.parse(J(est));
    delete c.atualizadoEm;
    if (c.perfil) PERFIL_LOCAL.forEach((k) => delete c.perfil[k]);
    return c;
  }
  function eq(a, b) { return J(a) === J(b); }
  function ehObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function temIds(a) { return Array.isArray(a) && a.length > 0 && a.every((x) => ehObj(x) && x.id != null); }

  function virgem(est) {
    if (!est) return true;
    const vazio = (a) => !Array.isArray(a) || a.length === 0;
    return vazio(est.sessoes) && vazio(est.respostas) && vazio(est.simulados) &&
      !Object.keys(est.cards || {}).length &&
      (est.materias || []).every((m) => (m.topicos || []).every((t) => t.status === "novo"));
  }
  function resumo(est) {
    const ses = (est.sessoes || []).length, q = (est.respostas || []).length;
    return `${ses} ${ses === 1 ? "sessão" : "sessões"} de estudo e ${q} ${q === 1 ? "questão respondida" : "questões respondidas"}`;
  }

  /* --------------------------- junção em 3 vias ---------------------------- */
  function merge3(b, l, c, lRecente, chave) {
    if (eq(l, c)) return l;
    if (eq(l, b)) return c; // só a nuvem mudou
    if (eq(c, b)) return l; // só o aparelho mudou
    // os dois mudaram: desce no detalhe quando dá
    if (ehObj(l) && ehObj(c)) {
      const bb = ehObj(b) ? b : {};
      const out = {};
      new Set([...Object.keys(l), ...Object.keys(c)]).forEach((k) => {
        const v = merge3(bb[k], l[k], c[k], lRecente, k);
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    if (Array.isArray(l) && Array.isArray(c)) {
      if (temIds(l) || temIds(c)) return mergeLista(Array.isArray(b) ? b : [], l, c, lRecente);
      if (chave === "qErradas") return mergeConjunto(Array.isArray(b) ? b : [], l, c);
    }
    return lRecente ? l : c;
  }
  function mergeLista(b, l, c, lRecente) {
    const mapa = (a) => new Map(a.filter(ehObj).map((x) => [x.id, x]));
    const mb = mapa(b), ml = mapa(l), mc = mapa(c);
    const ids = [];
    const visto = new Set();
    [...l, ...c].forEach((x) => { if (ehObj(x) && !visto.has(x.id)) { visto.add(x.id); ids.push(x.id); } });
    const out = [];
    ids.forEach((id) => {
      const inB = mb.has(id), inL = ml.has(id), inC = mc.has(id);
      if (inL && inC) out.push(merge3(mb.get(id), ml.get(id), mc.get(id), lRecente));
      else if (inL) { if (!inB || !eq(ml.get(id), mb.get(id))) out.push(ml.get(id)); } // novo aqui, ou apagado lá mas editado aqui
      else if (inC) { if (!inB || !eq(mc.get(id), mb.get(id))) out.push(mc.get(id)); }
    });
    return out;
  }
  function mergeConjunto(b, l, c) {
    const sb = new Set(b), sl = new Set(l), sc = new Set(c);
    const out = l.filter((x) => sc.has(x) || !sb.has(x));
    c.forEach((x) => { if (!sl.has(x) && !sb.has(x)) out.push(x); });
    return out;
  }

  /* --------------------------- Google (login) ------------------------------ */
  let gisPromessa = null;
  function carregarGIS() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (gisPromessa) return gisPromessa;
    gisPromessa = new Promise((ok, falha) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => { gisPromessa = null; falha(new Error("gis")); };
      document.head.appendChild(s);
    });
    return gisPromessa;
  }
  function gisPronto() { return !!(window.google && google.accounts && google.accounts.oauth2); }
  // precisa ser chamada DIRETO no toque (senão o navegador bloqueia a janelinha)
  function pedirToken() {
    return new Promise((ok, falha) => {
      if (!gisPronto()) { carregarGIS().catch(() => {}); falha({ gis: true }); return; }
      const cliente = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: ESCOPO,
        login_hint: meta.email || undefined,
        callback: (r) => {
          if (!r || r.error || !r.access_token) { falha(r || {}); return; }
          meta.token = r.access_token;
          meta.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
          salvarMeta();
          ok();
        },
        error_callback: (e) => falha(e || {}),
      });
      cliente.requestAccessToken({ prompt: meta.email ? "" : "select_account" });
    });
  }

  /* --------------------------- Drive (API REST) ---------------------------- */
  async function api(url, opts) {
    const o = Object.assign({}, opts || {});
    o.headers = Object.assign({ Authorization: "Bearer " + meta.token }, o.headers || {});
    const r = await fetch(url, o);
    if (r.status === 401 || r.status === 403) {
      if (r.status === 401) { meta.token = null; salvarMeta(); }
      const e = new Error("auth " + r.status); e.auth = r.status === 401; throw e;
    }
    if (!r.ok) throw new Error("drive " + r.status);
    return r;
  }
  async function listar() {
    const r = await api(`${API}/files?spaces=appDataFolder&pageSize=100&fields=files(id,name,modifiedTime)`);
    return (await r.json()).files || [];
  }
  async function baixar(id) {
    const r = await api(`${API}/files/${id}?alt=media`);
    return r.json();
  }
  async function enviar(id, nome, obj) {
    const corpo = J(obj);
    if (id) {
      const r = await api(`${UP}/files/${id}?uploadType=media&fields=id,modifiedTime`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: corpo,
      });
      return r.json();
    }
    const bnd = "rumo" + Math.random().toString(36).slice(2);
    const multi = `--${bnd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      J({ name: nome, parents: ["appDataFolder"] }) +
      `\r\n--${bnd}\r\nContent-Type: application/json\r\n\r\n${corpo}\r\n--${bnd}--`;
    const r = await api(`${UP}/files?uploadType=multipart&fields=id,modifiedTime`, {
      method: "POST", headers: { "Content-Type": `multipart/related; boundary=${bnd}` }, body: multi,
    });
    return r.json();
  }
  async function apagar(id) { await api(`${API}/files/${id}`, { method: "DELETE" }); }
  async function obterEmail() {
    try {
      const r = await api(`${API}/about?fields=user(emailAddress)`);
      const j = await r.json();
      return (j.user && j.user.emailAddress) || "";
    } catch (e) { return ""; }
  }
  function pacote(est) { return { app: "rumo-sefaz", formato: 1, atualizadoEm: Date.now(), estado: est }; }

  /* --------------------------- aplicar no aparelho ------------------------- */
  function aplicar(novoLimpo) {
    const atual = R().obter();
    const novo = JSON.parse(J(novoLimpo));
    novo.perfil = novo.perfil || {};
    PERFIL_LOCAL.forEach((k) => { if (atual.perfil && atual.perfil[k] !== undefined) novo.perfil[k] = atual.perfil[k]; });
    novo.atualizadoEm = atual.atualizadoEm || Date.now();
    R().substituir(novo);
  }
  function guardarSeguranca() {
    gravarJSON(SEGURANCA_KEY, { em: Date.now(), estado: R().obter() });
  }

  /* --------------------------- sincronização ------------------------------- */
  let rodando = null, deNovo = false, timerMudou = null;
  let status = "off"; // off | ok | sincronizando | tocar | offline | erro

  function pendente() {
    const b = lerBase();
    return !b || meta.forcar || !eq(limpo(R().obter()), b);
  }
  function sincronizar() {
    if (!meta.ativo || !CLIENT_ID) return Promise.resolve();
    if (rodando) { deNovo = true; return rodando; }
    rodando = (async () => {
      try { await _sync(); } finally {
        rodando = null;
        if (deNovo) { deNovo = false; agendar(800); }
      }
    })();
    return rodando;
  }
  async function _sync() {
    if (!navigator.onLine) { mostrar("offline"); return; }
    if (!tokenValido()) { mostrar("tocar"); return; }
    mostrar("sincronizando");
    try {
      const arquivos = await listar();
      const f = arquivos.find((a) => a.name === ARQ);
      let base = lerBase();
      let final, precisaEnviar;

      if (!f || meta.forcar) {
        final = limpo(R().obter()); precisaEnviar = true;
      } else if (base && f.modifiedTime === meta.modNuvem) {
        final = limpo(R().obter()); precisaEnviar = !eq(final, base);
      } else {
        const pac = await baixar(f.id);
        const nuvem = pac && pac.estado;
        if (!nuvem || !Array.isArray(nuvem.materias)) throw new Error("arquivo da nuvem inválido");
        // relê o aparelho DEPOIS do download (ela pode ter mexido enquanto baixava)
        const est = R().obter();
        const local = limpo(est);
        if (!base) {
          // aparelho conectado mas sem base (ex.: base apagada): não arrisca
          if (virgem(local) || eq(local, nuvem)) { final = nuvem; precisaEnviar = false; }
          else if (virgem(nuvem)) { final = local; precisaEnviar = true; }
          else { final = merge3({}, local, nuvem, true); precisaEnviar = !eq(final, nuvem); } // junta tudo (sem apagar nada)
        } else if (eq(local, base)) {
          final = nuvem; precisaEnviar = false;
        } else {
          final = merge3(base, local, nuvem, (est.atualizadoEm || 0) >= (pac.atualizadoEm || 0));
          precisaEnviar = !eq(final, nuvem);
        }
        if (!eq(final, local)) aplicar(final);
        meta.modNuvem = f.modifiedTime;
      }

      if (precisaEnviar) {
        const r = await enviar(f && f.id, ARQ, pacote(final));
        meta.modNuvem = r.modifiedTime;
      }
      salvarBase(final);
      meta.forcar = false;
      meta.ultimaSync = Date.now();
      salvarMeta();
      try { await versaoDoDia(arquivos, final); } catch (e) { /* versão é bônus */ }
      mostrar("ok");
    } catch (e) {
      console.warn("nuvem:", e);
      if (e && e.auth) mostrar("tocar");
      else mostrar(navigator.onLine ? "erro" : "offline");
    }
  }
  // 1 cópia por dia na pasta oculta; mantém as 7 mais recentes
  async function versaoDoDia(arquivos, est) {
    const hoje = hojeISO();
    const nome = PREFIXO_VERSAO + hoje + ".json";
    if (meta.versaoDia === hoje || arquivos.some((a) => a.name === nome)) { meta.versaoDia = hoje; salvarMeta(); return; }
    await enviar(null, nome, pacote(est));
    meta.versaoDia = hoje; salvarMeta();
    const versoes = arquivos.filter((a) => a.name.startsWith(PREFIXO_VERSAO)).map((a) => a.name).concat(nome).sort().reverse();
    const sobra = versoes.slice(MAX_VERSOES);
    for (const n of sobra) {
      const a = arquivos.find((x) => x.name === n);
      if (a) await apagar(a.id);
    }
  }
  function agendar(ms) {
    clearTimeout(timerMudou);
    timerMudou = setTimeout(() => { timerMudou = null; sincronizar(); }, ms);
  }

  /* --------------------------- indicador no topo --------------------------- */
  function haQuanto(t) {
    if (!t) return "";
    const min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return "agora";
    if (min < 60) return `há ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `há ${h} h`;
    const d = Math.floor(h / 24);
    return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  }
  function mostrar(s) {
    if (s) status = s;
    const chip = document.getElementById("chip-nuvem");
    if (!chip) return;
    if (!meta.ativo || !CLIENT_ID) { chip.hidden = true; atualizarCard(); return; }
    chip.hidden = false;
    let txt;
    if (status === "sincronizando") txt = "☁ sincronizando…";
    else if (status === "tocar") txt = "☁ tocar pra sincronizar";
    else if (status === "offline") txt = pendente() ? "☁ sem internet · mudanças esperando" : "☁ sem internet";
    else if (status === "erro") txt = "☁ não sincronizou · tocar";
    else txt = "☁ " + (haQuanto(meta.ultimaSync) || "sincronizado");
    chip.textContent = txt;
    chip.className = "chip chip-nuvem " + status;
    chip.title = status === "ok" ? "Sincronizado com o seu Google Drive. Toque pra sincronizar agora." : "Toque pra sincronizar com o seu Google Drive";
    atualizarCard();
  }
  // toque no indicador: renova o acesso (se preciso) e sincroniza
  function tocarIndicador() {
    if (!meta.ativo) return;
    if (status === "sincronizando") return;
    if (!navigator.onLine) { R().toast("Sem internet. Fica tudo salvo aqui e sobe quando voltar."); return; }
    if (tokenValido()) { sincronizar(); return; }
    pedirToken().then(() => sincronizar()).catch((e) => {
      if (e && e.gis) R().toast("Carregando o Google… toque de novo.");
      else mostrar("tocar");
    });
  }

  /* --------------------------- conectar (1º acesso) ------------------------ */
  function conectar() {
    if (!CLIENT_ID) {
      R().modalInfo("Nuvem em configuração", "A conexão com o Google Drive ainda está sendo configurada. Enquanto isso, use o backup .json logo abaixo.");
      return;
    }
    if (!navigator.onLine) { R().modalInfo("Sem internet", "Pra conectar a nuvem é preciso estar conectada. Seus dados continuam salvos neste aparelho."); return; }
    // o pedido de acesso precisa sair direto do toque
    pedirToken().then(primeiroAcesso).catch((e) => {
      if (e && e.gis) R().toast("Carregando o Google… toque de novo.");
      else if (e && e.type === "popup_closed") R().toast("Login cancelado.");
      else R().modalInfo("Não deu pra entrar", "O Google não liberou o acesso agora. Tente de novo em instantes.");
    });
  }
  async function primeiroAcesso() {
    mostrarCarregando("Conferindo seus dados na nuvem…");
    let arquivos, nuvem = null, f;
    try {
      meta.email = await obterEmail();
      salvarMeta();
      arquivos = await listar();
      f = arquivos.find((a) => a.name === ARQ);
      if (f) {
        const pac = await baixar(f.id);
        nuvem = pac && pac.estado && Array.isArray(pac.estado.materias) ? pac.estado : null;
      }
    } catch (e) {
      R().fecharModal();
      R().modalInfo("Não deu pra ler a nuvem", "Confira a internet e tente de novo. Nada foi alterado.");
      return;
    }
    const local = limpo(R().obter());
    const M = R();
    const botoes = (a, b) => `<div class="btn-row">${a}${b || ""}</div>`;

    const ativar = () => { meta.ativo = true; salvarMeta(); guardarSeguranca(); };
    const concluir = () => { M.fecharModal(); sincronizar().then(() => { M.toast("Nuvem conectada ☁"); M.rerender(); }); };

    if (!nuvem || virgem(nuvem) || eq(nuvem, local)) {
      const bg = M.abrirModal(`<h3>Primeira sincronização</h3>
        <p class="sub">Neste aparelho: <strong>${resumo(local)}</strong>.<br>Na nuvem: ${nuvem && !virgem(nuvem) ? "os mesmos dados" : "vazia"}.</p>
        <p class="sub">Os dados deste aparelho vão pra nuvem. <strong>Nada é apagado.</strong></p>
        ${botoes('<button class="btn" id="nv-cancel" style="flex:1">Cancelar</button>', '<button class="btn primary" id="nv-ok" style="flex:1">Enviar pra nuvem</button>')}`);
      bg.querySelector("#nv-cancel").onclick = () => { M.fecharModal(); sair(true); };
      bg.querySelector("#nv-ok").onclick = () => { ativar(); meta.forcar = true; salvarMeta(); concluir(); };
      return;
    }
    if (virgem(local)) {
      const bg = M.abrirModal(`<h3>Achei seus dados na nuvem ☁</h3>
        <p class="sub">Na nuvem: <strong>${resumo(nuvem)}</strong>.<br>Este aparelho ainda está vazio.</p>
        <p class="sub">Vou trazer tudo pra cá.</p>
        ${botoes('<button class="btn" id="nv-cancel" style="flex:1">Cancelar</button>', '<button class="btn primary" id="nv-ok" style="flex:1">Baixar pra este aparelho</button>')}`);
      bg.querySelector("#nv-cancel").onclick = () => { M.fecharModal(); sair(true); };
      bg.querySelector("#nv-ok").onclick = () => {
        ativar(); aplicar(nuvem); salvarBase(nuvem); meta.modNuvem = f.modifiedTime; salvarMeta(); concluir();
      };
      return;
    }
    // mesmo caderno (aparelho que já sincronizou antes e foi desconectado):
    // junta os dois lados, sem apagar nada
    const mesmaOrigem = (local.materias || []).some((m) => (nuvem.materias || []).some((n) => n.id === m.id));
    if (mesmaOrigem) {
      const bg = M.abrirModal(`<h3>Juntar com a nuvem</h3>
        <p class="sub">Neste aparelho: <strong>${resumo(local)}</strong>.<br>Na nuvem: <strong>${resumo(nuvem)}</strong>.</p>
        <p class="sub">É o mesmo caderno: vou <strong>juntar os dois</strong>, sem apagar nada.</p>
        ${botoes('<button class="btn" id="nv-cancel" style="flex:1">Cancelar</button>', '<button class="btn primary" id="nv-ok" style="flex:1">Juntar e sincronizar</button>')}`);
      bg.querySelector("#nv-cancel").onclick = () => { M.fecharModal(); sair(true); };
      bg.querySelector("#nv-ok").onclick = () => {
        ativar();
        aplicar(merge3({}, limpo(R().obter()), nuvem, true));
        salvarBase(nuvem); meta.modNuvem = f.modifiedTime; salvarMeta(); concluir();
      };
      return;
    }
    // os dois lados com dados diferentes e sem histórico comum: ela escolhe;
    // o lado descartado vira um arquivo de backup baixado (nada se perde)
    const bg = M.abrirModal(`<h3>Os dois têm dados</h3>
      <p class="sub">Neste aparelho: <strong>${resumo(local)}</strong>.<br>Na nuvem: <strong>${resumo(nuvem)}</strong>.</p>
      <p class="sub">Escolha qual manter. O outro é salvo como arquivo de backup na pasta Downloads, pra não perder nada.</p>
      <div class="btn-row" style="flex-direction:column">
        <button class="btn primary" id="nv-local">Manter os deste aparelho</button>
        <button class="btn" id="nv-nuvem">Manter os da nuvem</button>
        <button class="btn" id="nv-cancel">Cancelar</button>
      </div>`);
    bg.querySelector("#nv-cancel").onclick = () => { M.fecharModal(); sair(true); };
    bg.querySelector("#nv-local").onclick = () => {
      M.baixarJSON(nuvem, `rumo-sefaz-nuvem-${hojeISO()}.json`);
      ativar(); meta.forcar = true; salvarMeta(); concluir();
    };
    bg.querySelector("#nv-nuvem").onclick = () => {
      M.baixarJSON(R().obter(), `rumo-sefaz-aparelho-${hojeISO()}.json`);
      ativar(); aplicar(nuvem); salvarBase(nuvem); meta.modNuvem = f.modifiedTime; salvarMeta(); concluir();
    };
  }
  function mostrarCarregando(txt) {
    R().abrirModal(`<h3>Nuvem ☁</h3><p class="sub">${txt}</p>`);
  }

  /* --------------------------- versões (voltar no tempo) ------------------- */
  async function abrirVersoes() {
    const M = R();
    if (!tokenValido()) {
      try { await pedirToken(); } catch (e) { M.toast("Toque de novo pra entrar no Google."); return; }
    }
    mostrarCarregando("Buscando as versões…");
    let versoes;
    try {
      versoes = (await listar()).filter((a) => a.name.startsWith(PREFIXO_VERSAO)).sort((a, b) => (a.name < b.name ? 1 : -1));
    } catch (e) { M.fecharModal(); M.modalInfo("Sem conexão", "Não deu pra buscar as versões agora."); return; }
    if (!versoes.length) { M.fecharModal(); M.modalInfo("Versões", "Ainda não há versões guardadas. A nuvem guarda uma cópia por dia, das últimas 7."); return; }
    const data = (n) => n.slice(PREFIXO_VERSAO.length, PREFIXO_VERSAO.length + 10).split("-").reverse().join("/");
    const bg = M.abrirModal(`<h3>Voltar pra uma versão</h3>
      <p class="sub">A nuvem guarda uma cópia por dia (últimas 7). Restaurar substitui os dados de agora, aqui e na nuvem.</p>
      <div class="nv-versoes">${versoes.map((v) => `<button class="btn" data-v="${v.id}" data-n="${v.name}">${data(v.name)}</button>`).join("")}</div>
      <div class="btn-row"><button class="btn" id="nv-cancel" style="flex:1">Fechar</button></div>`);
    bg.querySelector("#nv-cancel").onclick = M.fecharModal;
    bg.querySelectorAll("[data-v]").forEach((b) => {
      b.onclick = async () => {
        let pac;
        try { pac = await baixar(b.dataset.v); } catch (e) { M.modalInfo("Sem conexão", "Não deu pra baixar essa versão."); return; }
        if (!pac || !pac.estado || !Array.isArray(pac.estado.materias)) { M.modalInfo("Versão inválida", "Esse arquivo não pôde ser lido."); return; }
        const c = M.abrirModal(`<h3>Restaurar ${data(b.dataset.n)}?</h3>
          <p class="sub">Versão com <strong>${resumo(pac.estado)}</strong>.</p>
          <p class="sub">O que foi feito depois dela se perde (aqui e na nuvem). Na dúvida, baixe um backup antes.</p>
          <div class="btn-row"><button class="btn" id="nv-no" style="flex:1">Cancelar</button><button class="btn" id="nv-yes" style="flex:1;background:var(--coral)">Restaurar</button></div>`);
        c.querySelector("#nv-no").onclick = M.fecharModal;
        c.querySelector("#nv-yes").onclick = () => {
          M.baixarJSON(R().obter(), `rumo-sefaz-antes-de-restaurar-${hojeISO()}.json`);
          aplicar(pac.estado); meta.forcar = true; salvarMeta();
          M.fecharModal(); M.rerender();
          sincronizar().then(() => M.toast("Versão restaurada"));
        };
      };
    });
  }

  /* --------------------------- sair ---------------------------------------- */
  function sair(silencioso) {
    const fazer = () => {
      try { if (meta.token && gisPronto()) google.accounts.oauth2.revoke(meta.token, () => {}); } catch (e) { /* ok */ }
      meta = {}; salvarMeta();
      try { localStorage.removeItem(BASE_KEY); } catch (e) { /* ok */ }
      status = "off"; mostrar();
      R().rerender();
    };
    if (silencioso === true) { fazer(); return; }
    const M = R();
    const bg = M.abrirModal(`<h3>Desconectar a nuvem?</h3>
      <p class="sub">Este aparelho para de sincronizar. Seus dados continuam aqui e também na nuvem; dá pra conectar de novo quando quiser.</p>
      <div class="btn-row"><button class="btn" id="nv-no" style="flex:1">Cancelar</button><button class="btn" id="nv-yes" style="flex:1;background:var(--coral)">Desconectar</button></div>`);
    bg.querySelector("#nv-no").onclick = M.fecharModal;
    bg.querySelector("#nv-yes").onclick = () => { M.fecharModal(); fazer(); M.toast("Nuvem desconectada"); };
  }

  /* --------------------------- card da aba Sobre --------------------------- */
  function esc(s) { return R().esc(s); }
  function cardHTML() {
    if (!meta.ativo) {
      return `<h3>☁ Nuvem</h3>
        <p class="dica">Guarde seu histórico no <strong>seu Google Drive</strong> e use o app no tablet, no celular ou no computador com os mesmos dados.</p>
        <button class="btn primary" id="nv-entrar">Entrar com Google</button>
        <p class="dica" style="font-size:13px;margin-top:8px">O app só acessa uma pasta oculta dele no seu Drive. Seus outros arquivos ficam fora.</p>`;
    }
    let st;
    if (status === "sincronizando") st = "sincronizando…";
    else if (status === "tocar") st = "acesso do Google expirou: toque em Sincronizar agora";
    else if (status === "offline") st = "sem internet" + (pendente() ? " · mudanças esperando" : "");
    else if (status === "erro") st = "a última tentativa falhou";
    else st = meta.ultimaSync ? "sincronizado " + haQuanto(meta.ultimaSync) : "conectado";
    return `<h3>☁ Nuvem</h3>
      <p class="dica" style="margin:0">${meta.email ? esc(meta.email) : "conta Google conectada"}</p>
      <p class="dica nv-st ${status}">${st}</p>
      <div class="btn-row">
        <button class="btn primary" id="nv-sync" style="flex:1">⟳ Sincronizar agora</button>
        <button class="btn" id="nv-versoes" style="flex:1">🕘 Versões</button>
      </div>
      <button class="link-btn nv-sair" id="nv-sair">Desconectar neste aparelho</button>`;
  }
  function ligarCard() {
    const card = document.getElementById("card-nuvem");
    if (!card) return;
    // sem Client ID a nuvem ainda não existe: o card fica escondido
    card.hidden = !CLIENT_ID;
    if (!CLIENT_ID) return;
    card.innerHTML = cardHTML();
    const on = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener("click", fn); };
    on("nv-entrar", conectar);
    on("nv-sync", tocarIndicador);
    on("nv-versoes", abrirVersoes);
    on("nv-sair", () => sair());
    if (navigator.onLine) carregarGIS().catch(() => {}); // deixa pronto pro toque
  }
  function atualizarCard() { if (document.getElementById("card-nuvem")) ligarCard(); }

  /* --------------------------- gatilhos ------------------------------------ */
  // chamado pelo app a cada salvar(): espera ela parar de mexer e envia
  function mudou() {
    if (!meta.ativo) return;
    agendar(4000);
  }
  function iniciar() {
    const chip = document.getElementById("chip-nuvem");
    if (chip) chip.addEventListener("click", tocarIndicador);
    mostrar(meta.ativo ? (tokenValido() ? "ok" : "tocar") : "off");
    // os gatilhos ficam sempre ligados (ela pode conectar depois, sem recarregar)
    document.addEventListener("visibilitychange", () => {
      if (!meta.ativo) return;
      if (document.hidden) { if (tokenValido() && pendente()) { clearTimeout(timerMudou); sincronizar(); } }
      else if (!meta.ultimaSync || Date.now() - meta.ultimaSync > 30000) sincronizar();
      else mostrar();
    });
    window.addEventListener("online", () => { if (meta.ativo) sincronizar(); });
    window.addEventListener("offline", () => { if (meta.ativo) mostrar("offline"); });
    setInterval(() => { if (meta.ativo && status === "ok") mostrar(); }, 60000);
    if (!meta.ativo || !CLIENT_ID) return;
    if (navigator.onLine) carregarGIS().catch(() => {});
    sincronizar(); // ao abrir
  }

  // restaurar um backup .json vira a "nova verdade" também na nuvem
  function forcarEnvio() { if (meta.ativo) { meta.forcar = true; salvarMeta(); } }

  window.NUVEM = {
    mudou, sincronizar, ligarCard, forcarEnvio,
    ativo: () => !!meta.ativo,
    _t: { merge3, limpo, virgem, primeiroAcesso, setClientId: (id) => { CLIENT_ID = id; }, meta: () => meta, recarregarMeta: () => { meta = lerJSON(META_KEY) || {}; }, lerBase, status: () => status },
  };
  iniciar();
})();
