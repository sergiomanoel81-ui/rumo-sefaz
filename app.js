/* ===========================================================================
   Rumo à SEFAZ — lógica do app (roteador + motor do cronograma + telas)
   =========================================================================== */
(function () {
  const S = window.SEFAZ;
  let estado = S.carregarEstado();

  // Migração de conteúdo: adiciona matérias/tópicos novos do edital e atualiza
  // os já existentes, SEM apagar o que a usuária já estudou (tópicos com
  // progresso são preservados; só os ainda 'novo' são substituídos pelos do
  // conteúdo atualizado).
  function migrarConteudo() {
    let mudou = false;
    let next = estado.materias.reduce((mx, m) => Math.max(mx, m.ordem), -1) + 1;
    // 1) matérias faltantes
    S.SEED.materias.forEach((sm) => {
      if (!estado.materias.some((m) => m.nome === sm.nome)) {
        estado.materias.push({
          id: S.uid("mat"), nome: sm.nome, pesoQ: sm.pesoQ, prioridade: "auto", ordem: next++,
          topicos: sm.topicos.map((t, j) => ({ id: S.uid("top"), nome: t, ordem: j, status: "novo", estudadoEm: null })),
        });
        mudou = true;
      }
    });
    // 2) enriquece tópicos quando a versão do conteúdo subiu
    if ((estado.contentVersion || 1) < S.SEED.contentVersion) {
      S.SEED.materias.forEach((sm) => {
        const m = estado.materias.find((x) => x.nome === sm.nome);
        if (!m) return;
        m.pesoQ = sm.pesoQ;
        const mantidos = m.topicos.filter((t) => t.status !== "novo"); // preserva progresso
        const novos = sm.topicos
          .filter((tn) => !mantidos.some((t) => t.nome === tn))
          .map((tn) => ({ id: S.uid("top"), nome: tn, status: "novo", estudadoEm: null }));
        m.topicos = [...mantidos, ...novos].map((t, j) => ({ ...t, ordem: j }));
      });
      estado.contentVersion = S.SEED.contentVersion;
      estado.perfil.planoDia = null; // ids antigos podem não existir mais
      mudou = true;
    }
    if (mudou) S.salvarEstado(estado);
  }
  migrarConteudo();
  function normalizar() {
    // v8: respostas da aba Questões e fila de questões erradas
    if (!Array.isArray(estado.respostas)) estado.respostas = []; // {id, d, m, f, ok}
    if (!Array.isArray(estado.qErradas)) estado.qErradas = []; // ids de questões
    // v9: revisão adaptativa (FSRS), simulados e dados da prova
    if (!estado.cards || typeof estado.cards !== "object") estado.cards = {}; // topicoId -> {c: card FSRS, m: materiaId, n: revisões feitas}
    if (!Array.isArray(estado.revLog)) estado.revLog = []; // {id, d, t, r}
    if (!Array.isArray(estado.simulados)) estado.simulados = []; // {id, data, nome, total, acertos, minutos, obs}
    if (estado.concurso.posEdital == null) estado.concurso.posEdital = false;
    // v12 (nuvem): todo registro ganha um identificador, pra juntar aparelhos sem duplicar
    let ganhou = false;
    estado.respostas.forEach((r) => { if (!r.id) { r.id = S.uid("r"); ganhou = true; } });
    estado.revLog.forEach((r) => { if (!r.id) { r.id = S.uid("rv"); ganhou = true; } });
    if (ganhou) S.salvarEstado(estado);
  }
  normalizar();

  /* =========================== MODO RECEITA (v13) ==========================
     Até a prova da Receita (21/03/2027) o tempo é dividido em três blocos:
     base comum (as duas provas), Legislação da Bahia (SEFAZ) e matérias só da
     Receita. Dentro de cada matéria vem primeiro o que mais cai na FGV, com os
     pré-requisitos na frente. Regra combinada com a Clara para o edital da
     SEFAZ: prova da SEFAZ antes da Receita = 100% SEFAZ; até 1 mês depois =
     Bahia sobe pra 30%; mais de 1 mês depois = divisão normal até 21/03.      */
  const R = window.RECEITA || null;
  const INC_RANK = { alta: 0, media: 1, baixa: 2 };
  const GRUPO_LABEL = { comum: "Base comum (as duas provas)", ba: "Legislação da Bahia (SEFAZ)", receita: "Só da Receita", pausada: "Pausadas até o edital da SEFAZ" };
  const PROVA_LBL = { ambas: "as duas", receita: "Receita", sefaz: "SEFAZ" };
  function slug(s) { return s.normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase().slice(0, 12); }
  function dowDe(iso) { return new Date(iso + "T00:00:00").getDay(); }
  function grupoDe(m) { return m.grupo || (R && R.GRUPOS[m.nome]) || "comum"; }
  function migrarReceita() {
    if (!R || (estado.receitaV || 0) >= R.versao) return;
    if (!estado.receita) estado.receita = { ativo: true, dataProva: R.dataProva, divisao: { ...R.divisao }, inicio: S.hojeISO() };
    const p = estado.perfil;
    if (!Array.isArray(p.minutosDia) || p.minutosDia.length !== 7) p.minutosDia = R.minutosDia.slice();
    if (!p.sessaoMin) p.sessaoMin = R.sessaoMin;
    if (!estado.discursiva) estado.discursiva = { notas: [], feitos: {}, escrita: null };
    const novoTop = (id, x, ordem, prova) => Object.assign(
      { id, nome: x.nome, ordem, status: "novo", estudadoEm: null, prova, inc: x.inc },
      x.base ? { base: true } : {}, x.sh ? { sh: true } : {});
    let next = estado.materias.reduce((mx, m) => Math.max(mx, m.ordem), -1) + 1;
    // matérias novas (ids fixos, pra nuvem não duplicar entre aparelhos)
    R.MATERIAS.forEach((rm) => {
      const id = "rfb_" + rm.key;
      let m = estado.materias.find((x) => x.id === id) || estado.materias.find((x) => x.nome === rm.nome);
      if (!m) {
        m = { id, nome: rm.nome, pesoQ: rm.pesoQ, prioridade: "auto", ordem: next++, grupo: "receita", topicos: [] };
        estado.materias.push(m);
      }
      m.grupo = "receita";
      rm.topicos.forEach((x, j) => {
        const tid = id + "_" + String(j + 1).padStart(2, "0");
        if (!m.topicos.some((t) => t.id === tid)) m.topicos.push(novoTop(tid, x, j, "receita"));
      });
    });
    // matérias que ela já tinha: bloco, etiquetas e tópicos extras da Receita
    estado.materias.forEach((m) => {
      if (m.id.startsWith("rfb_")) return;
      if (!m.grupo) m.grupo = R.GRUPOS[m.nome] || "comum";
      const regras = R.REGRAS[m.nome] || [];
      m.topicos.forEach((t) => {
        if (t.prova) return;
        if (m.grupo === "ba") { t.prova = /simples/i.test(t.nome) ? "ambas" : "sefaz"; t.inc = "media"; return; }
        if (m.grupo === "pausada") { t.prova = "sefaz"; t.inc = "media"; return; }
        const r = regras.find(([re]) => re.test(t.nome));
        t.prova = r ? r[2] : "ambas";
        t.inc = r ? r[1] : "media";
        if (r && r[3]) t.base = true;
      });
      const extras = R.EXTRAS[m.nome];
      if (extras) {
        const k = slug(m.nome);
        let ordem = m.topicos.reduce((mx, t) => Math.max(mx, t.ordem || 0), -1) + 1;
        extras.forEach((x, j) => {
          const tid = "rfbx_" + k + "_" + String(j + 1).padStart(2, "0");
          if (!m.topicos.some((t) => t.id === tid)) m.topicos.push(novoTop(tid, x, ordem++, "receita"));
        });
      }
    });
    estado.receitaV = R.versao;
    replanejarHoje();
    salvar();
  }
  function faseReceita() {
    const r = estado.receita;
    if (!R || !r || !r.ativo) return { modo: "sefaz", motivo: "Modo Receita desligado." };
    const hoje = S.hojeISO();
    if (hoje > r.dataProva) return { modo: "sefaz", motivo: "A prova da Receita já passou: agora é 100% SEFAZ." };
    const sz = estado.concurso.dataProva;
    if (sz && sz >= hoje && sz <= r.dataProva) return { modo: "sefaz", motivo: "A prova da SEFAZ vem antes da Receita (ou no mesmo dia): foco total na SEFAZ." };
    const d = r.divisao;
    if (sz && sz >= hoje && sz <= S.addDiasISO(r.dataProva, 30)) {
      const ba = Math.max(d.ba, 30);
      return { modo: "receita", div: { comum: d.comum, ba, receita: Math.max(0, 100 - d.comum - ba) }, motivo: "A prova da SEFAZ é até 1 mês depois da Receita: a Legislação da Bahia subiu pra 30%." };
    }
    return { modo: "receita", div: { ...d }, motivo: sz ? "A prova da SEFAZ é mais de 1 mês depois da Receita: segue a divisão combinada até 21/03 e depois vira 100% SEFAZ." : "Quando sair a data da prova da SEFAZ, informe aqui: o plano se ajusta sozinho." };
  }
  function modoReceita() { return faseReceita().modo === "receita"; }
  function capDia(iso) {
    if (estado.receita && iso >= estado.receita.dataProva) return 0;
    return (estado.perfil.minutosDia || [])[dowDe(iso)] || 0;
  }
  function durTopico(t) { return t.inc === "baixa" ? R.leituraMin : (estado.perfil.sessaoMin || R.sessaoMin); }
  function pesoReceita(m) {
    if (m.id.startsWith("rfb_")) { const x = R.MATERIAS.find((rm) => "rfb_" + rm.key === m.id); return x ? x.peso : 8; }
    return R.PESOS[m.nome] || 4;
  }
  function topicosReceitaOrdenados(m) {
    const pr = (t) => (t.prova === "sefaz" && grupoDe(m) !== "ba" ? 1 : 0);
    return m.topicos.filter((t) => t.status !== "concluido").sort((a, b) =>
      pr(a) - pr(b) || (b.base ? 1 : 0) - (a.base ? 1 : 0) || (INC_RANK[a.inc] ?? 1) - (INC_RANK[b.inc] ?? 1) || a.ordem - b.ordem);
  }
  // Fila do modo Receita: reparte os minutos entre os blocos conforme a
  // divisão e, dentro de cada bloco, entre as matérias conforme o peso delas
  // na prova (toda matéria aparece de tempos em tempos, nenhuma fica zerada).
  // A fila continua de um dia pro outro: o tempo que cada matéria (e cada bloco) já
  // recebeu desde o início do modo Receita entra na conta. Assim o que ficou sem fazer
  // ontem vem primeiro hoje, e o rodízio não recomeça do zero todo dia.
  // `contar`: tópicos já reservados (o plano de hoje), pra prévia dos próximos dias.
  function filaReceita(div, contar) {
    div = div || faseReceita().div || R.divisao;
    const ini = (estado.receita && estado.receita.inicio) || "2026-12-20"; // dia em que a v13 entrou no ar
    const reservado = new Set(contar || []);
    const usado = (m) => m.topicos.reduce((a, t) =>
      a + ((t.status === "concluido" && t.estudadoEm && t.estudadoEm >= ini) || reservado.has(t.id) ? durTopico(t) : 0), 0);
    const blocos = ["comum", "ba", "receita"].map((g) => {
      const mats = estado.materias.filter((m) => grupoDe(m) === g)
        .map((m) => ({ m, w: pesoReceita(m), u: usado(m), tops: topicosReceitaOrdenados(m).filter((t) => !reservado.has(t.id)) }));
      const peso = div[g] || 0;
      return {
        g, peso, vt: peso ? mats.reduce((a, x) => a + x.u, 0) / peso : 0,
        mats: mats.map((x) => ({ ...x, vt: x.u / x.w })).filter((x) => x.tops.length),
      };
    }).filter((b) => b.peso > 0 && b.mats.length);
    const out = [];
    let guarda = 0;
    while (blocos.length && guarda++ < 5000) {
      blocos.sort((a, b) => a.vt - b.vt);
      const b = blocos[0];
      b.mats.sort((x, y) => x.vt - y.vt);
      const f = b.mats[0];
      const top = f.tops.shift();
      const min = durTopico(top);
      out.push({ tipo: "topico", mat: f.m, top, min });
      f.vt += min / f.w;
      b.vt += min / b.peso;
      if (!f.tops.length) b.mats.shift();
      if (!b.mats.length) blocos.shift();
    }
    return out;
  }
  // Discursiva: tema da semana (segunda a domingo), a partir de 21/12/2026
  function semanaDisc(iso) {
    return Math.round((new Date(inicioSemana(iso) + "T00:00:00") - new Date(R.inicioDisc + "T00:00:00")) / 864e5 / 7);
  }
  function temaDaSemana(iso) {
    if (!R) return null;
    const n = semanaDisc(iso);
    return n >= 0 && n < R.TEMAS.length ? { n, tema: R.TEMAS[n] } : null;
  }
  // Itens fixos do dia: leitura da discursiva (seg–sex); domingo = escrita + revisão da semana
  function extrasDoDia(iso) {
    const cap = capDia(iso);
    if (!cap || !estado.discursiva) return [];
    const dow = dowDe(iso);
    const td = temaDaSemana(iso);
    const x = [];
    if (td && dow >= 1 && dow <= 5) x.push({ tipo: "x", id: `x:ler:${iso}`, titulo: `Discursiva · ${R.DIA_LEITURA[dow - 1]}`, sub: td.tema.titulo, min: R.leituraMin });
    if (dow === 0) {
      if (td) x.push({ tipo: "x", id: `x:escrever:${iso}`, titulo: "Discursiva · escrever como na prova", sub: td.tema.titulo, min: R.discMin });
      x.push({ tipo: "x", id: `x:revisar:${iso}`, titulo: "Revisão da semana", sub: "reveja os tópicos que você estudou de segunda a sábado", min: Math.max(0, cap - (td ? R.discMin : 0)) });
    }
    x.forEach((i) => { i.feito = !!estado.discursiva.feitos[i.id]; });
    return x;
  }
  function montarDiaReceita(iso, fila, fixos) {
    const base = [...extrasDoDia(iso), ...(fixos || [])];
    let cap = capDia(iso) - base.reduce((a, i) => a + i.min, 0);
    const pegos = [];
    while (cap >= 15 && fila.length) {
      const j = fila.slice(0, 12).findIndex((x) => x.min <= cap);
      if (j < 0) break;
      const [x] = fila.splice(j, 1);
      pegos.push(x);
      cap -= x.min;
    }
    // sobra do dia (menos que uma sessão): revisões e questões
    if (cap >= 15) pegos.push(itemQuestoes(iso, cap));
    return [...base, ...pegos];
  }
  function itemQuestoes(iso, min) {
    const id = `x:questoes:${iso}`;
    return { tipo: "x", id, titulo: "Revisões e questões", sub: "faça as revisões do dia e questões do que você estudou", min, feito: !!(estado.discursiva && estado.discursiva.feitos[id]) };
  }
  function idDoItem(it) { return it.tipo === "x" ? it.id : it.top.id; }
  function resolverIds(ids, dia) {
    const extras = extrasDoDia(dia);
    const itens = [];
    let comQuestoes = false;
    ids.forEach((id) => {
      if (id.startsWith("x:questoes:")) { comQuestoes = true; return; }
      if (id.startsWith("x:")) { const x = extras.find((e) => e.id === id); if (x) itens.push(x); return; }
      const a = acharTopico(id);
      if (a) itens.push({ tipo: "topico", mat: a.m, top: a.t, min: R ? durTopico(a.t) : 0 });
    });
    if (comQuestoes) itens.push(itemQuestoes(dia, Math.max(15, capDia(dia) - itens.reduce((a, i) => a + i.min, 0))));
    return itens;
  }

  /* --------------------------- FSRS (revisão adaptativa) ------------------- */
  const FSRS_LIB = window.FSRS || null;
  function diasAteProva() {
    if (!estado.concurso.dataProva) return null;
    return Math.round((new Date(estado.concurso.dataProva + "T00:00:00") - new Date(S.hojeISO() + "T00:00:00")) / 864e5);
  }
  // dias até a próxima prova que ainda vem: a da SEFAZ e, com o modo Receita ligado, a da Receita
  function diasAteProximaProva() {
    const datas = [estado.concurso.dataProva];
    if (estado.receita && estado.receita.ativo) datas.push(estado.receita.dataProva);
    const hoje = new Date(S.hojeISO() + "T00:00:00");
    const ds = datas.filter(Boolean).map((d) => Math.round((new Date(d + "T00:00:00") - hoje) / 864e5)).filter((n) => n > 1);
    return ds.length ? Math.min(...ds) : null;
  }
  function tetoRevisao() {
    const ate = diasAteProximaProva();
    return ate ? Math.min(60, ate - 1) : 60; // a última revisão cai no máximo na véspera da prova
  }
  function motorFSRS() {
    if (!FSRS_LIB) return null;
    const teto = tetoRevisao();
    return FSRS_LIB.fsrs(FSRS_LIB.generatorParameters({ enable_fuzz: false, enable_short_term: false, request_retention: 0.9, maximum_interval: teto }));
  }
  function hidratar(c) {
    return Object.assign({}, c, { due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined });
  }
  function isoLocal(data) {
    const d = new Date(data); d.setHours(0, 0, 0, 0);
    return d.toISOString().slice(0, 10);
  }
  // revisões antigas (1/7/15/30 dias) viram cartões FSRS, vencendo na data da próxima revisão pendente
  (function migrarRevisoesParaFSRS() {
    if (estado.fsrsMigrado || !FSRS_LIB) return;
    const prox = {};
    (estado.revisoes || []).filter((r) => !r.feito).forEach((r) => {
      if (!prox[r.topicoId] || r.data < prox[r.topicoId].data) prox[r.topicoId] = r;
    });
    Object.values(prox).forEach((r) => {
      if (!estado.cards[r.topicoId]) {
        estado.cards[r.topicoId] = { c: FSRS_LIB.createEmptyCard(new Date(r.data + "T09:00:00")), m: r.materiaId, n: 0 };
      }
    });
    estado.fsrsMigrado = true;
    S.salvarEstado(estado);
  })();

  /* --------------------------- helpers de prioridade ----------------------- */
  const DIAS_NOME = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const TIERS = ["baixa", "media", "alta", "maxima"];
  const TIER_LABEL = { baixa: "Baixa", media: "Média", alta: "Alta", maxima: "Máxima" };
  const TIER_PESO = { baixa: 1, media: 2, alta: 3, maxima: 4 };

  function prioridadeAutomatica(m) {
    if (m.pesoQ >= 15) return "maxima";
    if (m.pesoQ >= 8) return "alta";
    if (m.pesoQ >= 4) return "media";
    return "baixa";
  }
  function prioridadeEfetiva(m) {
    return m.prioridade === "auto" ? prioridadeAutomatica(m) : m.prioridade;
  }
  function pesoNum(m) {
    return TIER_PESO[prioridadeEfetiva(m)];
  }

  /* --------------------------- motor do cronograma ------------------------- */
  // Regra (pedido da Clara): estudar PRIMEIRO as matérias de prioridade máxima,
  // em rodízio entre elas, sem misturar com as de prioridade menor. Quando uma
  // delas termina, entra a próxima da fila — ordenada por prioridade
  // (alta > média > baixa) e, dentro da mesma prioridade, pela ordem manual.
  // O nº de matérias estudadas ao mesmo tempo = quantas estão em "máxima".
  // modo SEFAZ: as matérias e os tópicos só da Receita ficam de fora
  function materiasSefaz() { return estado.materias.filter((m) => grupoDe(m) !== "receita"); }
  function topicosSefaz(m) { return m.topicos.filter((t) => t.prova !== "receita"); }
  function materiasOrdenadas() {
    return materiasSefaz().sort((a, b) => pesoNum(b) - pesoNum(a) || a.ordem - b.ordem);
  }
  function tamanhoFoco() {
    const mats = materiasSefaz();
    if (!mats.length) return 1;
    const topo = Math.max(...mats.map(pesoNum));
    return Math.max(1, mats.filter((m) => pesoNum(m) === topo).length);
  }
  function ordenarPendentes() {
    const filas = materiasOrdenadas().map((m) => ({
      m,
      tops: topicosSefaz(m).filter((t) => t.status !== "concluido").sort((x, y) => x.ordem - y.ordem),
    }));
    const K = tamanhoFoco();
    let ativos = [];
    let prox = 0;
    const repor = () => {
      ativos = ativos.filter((f) => f.tops.length);
      while (ativos.length < K && prox < filas.length) {
        const f = filas[prox++];
        if (f.tops.length) ativos.push(f);
      }
    };
    repor();
    const out = [];
    let guarda = 0;
    while (ativos.length && guarda++ < 50000) {
      for (const f of ativos) if (f.tops.length) out.push({ mat: f.m, top: f.tops.shift() });
      repor();
    }
    return out;
  }
  // Situação de cada matéria agora: estudando (no rodízio), na fila ou concluída.
  function situacaoMaterias() {
    const K = tamanhoFoco();
    const sit = {};
    let ativos = 0;
    materiasOrdenadas().forEach((m) => {
      const pend = topicosSefaz(m).filter((t) => t.status !== "concluido").length;
      if (!pend) sit[m.id] = "concluida";
      else if (ativos < K) { sit[m.id] = "estudando"; ativos++; }
      else sit[m.id] = "fila";
    });
    return sit;
  }
  function acharTopico(id) {
    for (const m of estado.materias) {
      const t = m.topicos.find((x) => x.id === id);
      if (t) return { m, t };
    }
    return null;
  }
  // Recalcula o plano de hoje depois de mudar prioridade/ordem/ritmo: mantém o
  // que ela já marcou como feito hoje e completa o resto com a nova ordem.
  function replanejarHoje() {
    const dia = diaDoPlano();
    const pd = estado.perfil.planoDia;
    const manter = (pd && pd.data === dia && Array.isArray(pd.ids) ? pd.ids : []).filter((id) => {
      if (id.startsWith("x:")) return false;
      const x = acharTopico(id);
      return x && x.t.status === "concluido";
    });
    if (modoReceita()) {
      const fixos = resolverIds(manter, dia);
      const itens = montarDiaReceita(dia, filaReceita(), fixos);
      estado.perfil.planoDia = { data: dia, ids: itens.map(idDoItem), modo: "receita" };
      return;
    }
    const n = Math.max(1, estado.perfil.topicosPorDia);
    const novos = ordenarPendentes().map((x) => x.top.id).filter((id) => !manter.includes(id)).slice(0, Math.max(0, n - manter.length));
    estado.perfil.planoDia = { data: dia, ids: [...manter, ...novos], modo: "sefaz" };
  }
  // Próximos dias: o 1º é o plano de hoje (fixo); os seguintes seguem a fila.
  function planoProximosDias(qtdDias) {
    if (modoReceita()) {
      const { dia, itens } = planoDeHoje();
      const ja = new Set(itens.filter((i) => i.tipo === "topico").map((i) => i.top.id));
      const fila = filaReceita(null, [...ja]);
      const res = [{ iso: dia, dow: dowDe(dia), itens, hoje: true }];
      let iso = S.addDiasISO(dia, 1), seg = 0;
      while (res.length < qtdDias && seg++ < 60) {
        if (capDia(iso) > 0) res.push({ iso, dow: dowDe(iso), itens: montarDiaReceita(iso, fila) });
        iso = S.addDiasISO(iso, 1);
      }
      return res;
    }
    const { dia, itens } = planoDeHoje();
    const jaNoPlano = new Set(itens.map((i) => i.top.id));
    const fila = ordenarPendentes().filter((x) => !jaNoPlano.has(x.top.id));
    const porDia = Math.max(1, estado.perfil.topicosPorDia);
    const diasEstudo = estado.perfil.diasEstudo;
    const resultado = [{ iso: dia, dow: new Date(dia + "T00:00:00").getDay(), itens, hoje: true }];
    let iso = S.addDiasISO(dia, 1);
    let idx = 0, seg = 0;
    while (resultado.length < qtdDias && idx < fila.length && seg++ < 120) {
      const dow = new Date(iso + "T00:00:00").getDay();
      if (diasEstudo.includes(dow)) {
        const its = fila.slice(idx, idx + porDia);
        idx += its.length;
        resultado.push({ iso, dow, itens: its });
      }
      iso = S.addDiasISO(iso, 1);
    }
    return resultado;
  }
  // Ajuste pedido pela Clara (v10): Máxima = as 6 que ela estuda primeiro;
  // Constitucional entra em seguida; depois as demais. Roda uma vez.
  function migrarPrioridadesV10() {
    if (estado.prioridadesV10) return;
    const ordem = [
      ["Direito Tributário", "maxima"], ["Contabilidade Geral", "maxima"], ["Estatística", "maxima"],
      ["Legislação Tributária Estadual (BA)", "maxima"], ["Língua Portuguesa", "maxima"], ["Raciocínio Lógico-Matemático", "maxima"],
      ["Direito Constitucional", "alta"], ["Direito Administrativo", "media"], ["Noções de Informática", "media"],
      ["Noções de Igualdade Racial", "baixa"],
    ];
    let n = 0;
    ordem.forEach(([nome, tier]) => {
      const m = estado.materias.find((x) => x.nome === nome);
      if (m) { m.prioridade = tier; m.ordem = n++; }
    });
    estado.materias.filter((m) => !ordem.some(([nome]) => nome === m.nome)).forEach((m) => { m.ordem = n++; });
    estado.prioridadesV10 = true;
    replanejarHoje();
    salvar();
  }

  // Dia que o "Plano de hoje" representa: hoje, se for dia de estudo; senão o próximo.
  function diaDoPlano() {
    let iso = S.hojeISO();
    const dias = estado.perfil.diasEstudo;
    let seg = 0;
    if (modoReceita()) {
      while (!capDia(iso) && seg++ < 14) iso = S.addDiasISO(iso, 1);
      return iso;
    }
    while (!dias.includes(new Date(iso + "T00:00:00").getDay()) && seg++ < 14) {
      iso = S.addDiasISO(iso, 1);
    }
    return iso;
  }
  // Plano fixo do dia: uma vez montado, não troca de tópicos durante o dia —
  // os concluídos continuam aparecendo marcados. Troca só quando vira o dia.
  function planoDeHoje() {
    const dia = diaDoPlano();
    const modo = modoReceita() ? "receita" : "sefaz";
    const pd = estado.perfil.planoDia;
    const valido = pd && pd.data === dia && Array.isArray(pd.ids) && (pd.modo || "sefaz") === modo;
    let itens = valido ? resolverIds(pd.ids, dia) : [];
    if (!itens.length) {
      itens = modo === "receita"
        ? montarDiaReceita(dia, filaReceita())
        : ordenarPendentes().slice(0, Math.max(1, estado.perfil.topicosPorDia)).map((x) => ({ tipo: "topico", ...x }));
      estado.perfil.planoDia = { data: dia, ids: itens.map(idDoItem), modo };
      salvar();
    }
    return { dia, itens };
  }

  function estimativaSemanas() {
    const pendentes = ordenarPendentes().length;
    const porSemana = Math.max(1, estado.perfil.topicosPorDia) * estado.perfil.diasEstudo.length;
    return Math.max(0, Math.ceil(pendentes / porSemana));
  }

  function progresso() {
    let total = 0, feitos = 0;
    const rec = modoReceita();
    const mats = rec ? estado.materias.filter((m) => grupoDe(m) !== "pausada") : materiasSefaz();
    const porMateria = mats.map((m) => {
      const tops = rec ? m.topicos : topicosSefaz(m);
      const t = tops.length;
      const f = tops.filter((x) => x.status === "concluido").length;
      total += t; feitos += f;
      return { nome: m.nome, pct: t ? Math.round((f / t) * 100) : 0 };
    });
    return { geral: total ? Math.round((feitos / total) * 100) : 0, porMateria };
  }

  /* --------------------------- estatísticas -------------------------------- */
  function minutosDoDia(iso) {
    return estado.sessoes
      .filter((s) => s.data === iso)
      .reduce((a, s) => a + (s.minutos || 0), 0);
  }
  function streakDias() {
    let streak = 0;
    let iso = S.hojeISO();
    if (minutosDoDia(iso) === 0) iso = S.addDiasISO(iso, -1); // ainda não estudou hoje: conta até ontem
    let guarda = 0;
    while (minutosDoDia(iso) > 0 && guarda++ < 400) {
      streak++;
      iso = S.addDiasISO(iso, -1);
    }
    return streak;
  }
  function fmtMin(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return h > 0 ? `${h}h${m > 0 ? String(m).padStart(2, "0") : ""}` : `${m}min`;
  }
  // escapa texto vindo de fora (questões) antes de pôr no HTML
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function minutosUltimosDias(n) {
    let tot = 0;
    for (let i = 0; i < n; i++) tot += minutosDoDia(S.addDiasISO(S.hojeISO(), -i));
    return tot;
  }
  function inicioSemana(iso) { // segunda-feira da semana de iso
    const dow = new Date(iso + "T00:00:00").getDay();
    return S.addDiasISO(iso, -((dow + 6) % 7));
  }
  function nomeMateriaPorId(id) {
    const m = estado.materias.find((x) => x.id === id);
    return m ? m.nome : "";
  }
  // acertos juntando lançamentos manuais (sessões) e respostas da aba Questões
  function acertosPorMateria() {
    const por = {};
    const soma = (nome, q, a) => {
      if (!nome || !q) return;
      por[nome] = por[nome] || { q: 0, a: 0 };
      por[nome].q += q; por[nome].a += a;
    };
    estado.sessoes.forEach((s) => soma(nomeMateriaPorId(s.materiaId), s.questoes || 0, s.acertos || 0));
    estado.respostas.forEach((r) => soma(r.m, 1, r.ok ? 1 : 0));
    return por;
  }
  function acertosGeral() {
    let q = 0, a = 0;
    Object.values(acertosPorMateria()).forEach((x) => { q += x.q; a += x.a; });
    return { q, a, pct: q ? Math.round((a / q) * 100) : null };
  }

  /* --------------------------- revisões ------------------------------------ */
  // Ao concluir um tópico, nasce um cartão FSRS (o estudo conta como "Bom").
  function agendarRevisoes(topicoId, materiaId) {
    const F = motorFSRS();
    if (!F) return;
    const agora = new Date();
    const c = F.next(FSRS_LIB.createEmptyCard(agora), agora, FSRS_LIB.Rating.Good).card;
    estado.cards[topicoId] = { c, m: materiaId, n: 0 };
  }
  function cancelarRevisoes(topicoId) { delete estado.cards[topicoId]; }
  function cartoes() {
    return Object.entries(estado.cards).map(([topicoId, x]) => ({ topicoId, materiaId: x.m, n: x.n || 0, c: x.c, data: isoLocal(x.c.due) }));
  }
  function revisoesPendentes() {
    const hoje = S.hojeISO();
    return cartoes().filter((r) => r.data <= hoje).sort((a, b) => a.data.localeCompare(b.data));
  }
  // as 4 respostas possíveis. Pedido da Clara: "Difícil" volta sempre em 5 dias
  // (o FSRS puro dava 10 contra 14 do Bom); nunca depois do "Bom"
  const DIFICIL_DIAS = 5;
  function opcoesRevisao(x, agora) {
    const F = motorFSRS();
    if (!F) return null;
    const r = F.repeat(hidratar(x.c), agora);
    const dias = (due) => Math.max(1, Math.round((new Date(due) - agora) / 864e5));
    const bom = dias(r[3].card.due);
    const dif = Math.max(1, Math.min(DIFICIL_DIAS, bom, tetoRevisao()));
    const due = new Date(agora.getTime() + dif * 864e5);
    r[2].card = Object.assign({}, r[2].card, { due, scheduled_days: dif });
    // a biblioteca força Bom > Difícil e Fácil > Bom, o que pode passar do teto:
    // nenhuma resposta marca revisão depois da véspera da prova
    const teto = tetoRevisao();
    [1, 3, 4].forEach((g) => {
      if (dias(r[g].card.due) > teto) r[g].card = Object.assign({}, r[g].card, { due: new Date(agora.getTime() + teto * 864e5), scheduled_days: teto });
    });
    return r;
  }
  // prévia de quando volta cada resposta (Errei/Difícil/Bom/Fácil), em dias
  function previaRevisao(topicoId) {
    const x = estado.cards[topicoId];
    if (!x) return null;
    const agora = new Date();
    const r = opcoesRevisao(x, agora);
    if (!r) return null;
    const dias = (due) => Math.max(1, Math.round((new Date(due) - agora) / 864e5));
    return [1, 2, 3, 4].map((g) => dias(r[g].card.due));
  }
  // revisões avaliadas nesta abertura do app: ficam no lugar, com "Desfazer"
  // (o item não some, então o de baixo não sobe pra debaixo do dedo)
  const revFeitas = {};
  function revisar(topicoId, nota) {
    const F = motorFSRS(), x = estado.cards[topicoId];
    if (!F || !x) return;
    const antes = JSON.parse(JSON.stringify(x));
    x.c = opcoesRevisao(x, new Date())[nota].card;
    x.n = (x.n || 0) + 1;
    const logId = S.uid("rv");
    estado.revLog.push({ id: logId, d: S.hojeISO(), t: topicoId, r: nota });
    revFeitas[topicoId] = { antes, logId, nota, dia: S.hojeISO(), dataAntes: isoLocal(antes.c.due) };
    salvar();
  }
  function desfazerRevisao(topicoId) {
    const f = revFeitas[topicoId];
    if (!f) return;
    estado.cards[topicoId] = f.antes;
    estado.revLog = estado.revLog.filter((r) => r.id !== f.logId);
    delete revFeitas[topicoId];
    salvar();
  }
  function nomeTopico(id) {
    for (const m of estado.materias) {
      const t = m.topicos.find((x) => x.id === id);
      if (t) return { mat: m.nome, top: t.nome };
    }
    return { mat: "", top: "(tópico removido)" };
  }

  /* --------------------------- util DOM ------------------------------------ */
  function el(id) { return document.getElementById(id); }
  function salvar() {
    estado.atualizadoEm = Date.now();
    S.salvarEstado(estado);
    if (window.NUVEM) window.NUVEM.mudou();
  }

  /* ============================ TELA: HOJE ================================= */
  function renderHoje() {
    const nome = esc(estado.perfil.nome || "estudante");
    const hoje = S.hojeISO();
    const meta = estado.perfil.metaDiariaMin;
    const hojeMin = minutosDoDia(hoje);
    const media7 = Math.round(minutosUltimosDias(7) / 7);
    const ac = acertosGeral();
    const prog = progresso();
    const revs = revisoesPendentes();
    const { dia, itens } = planoDeHoje();
    const rec = modoReceita();
    const ehHojeEstudo = dia === hoje;
    const feito = (it) => (it.tipo === "x" ? it.feito : it.top.status === "concluido");
    const feitos = itens.filter(feito).length;
    const totalMin = itens.reduce((a, it) => a + (it.min || 0), 0);

    const tarefasHTML = itens.length
      ? itens.map((it) => it.tipo === "x" ? `
          <div class="task ${it.feito ? "done" : ""}" data-x="${it.id}">
            <button class="box" aria-label="Marcar como feito">✓</button>
            <div class="txt x-txt"><span class="mat">${esc(it.titulo)}</span>${esc(it.sub)}</div>
            <span class="meta">${fmtMin(it.min)}</span>
          </div>` : `
          <div class="task ${it.top.status === "concluido" ? "done" : ""}" data-top="${it.top.id}">
            <button class="box" aria-label="Marcar tópico">✓</button>
            <div class="txt"><span class="mat">${esc(it.mat.nome)}</span>${esc(it.top.nome)}${rec ? etiquetasTopico(it.top) : ""}</div>
            ${rec ? `<span class="meta">${fmtMin(it.min)}</span>` : ""}
          </div>`).join("")
      : `<div class="empty">${rec && estado.receita && hoje === estado.receita.dataProva ? "Hoje é a prova da Receita. Boa sorte! 🍀" : "Tudo em dia por aqui! 🎉"}</div>`;
    const diaDaProvaReceita = rec && estado.receita && hoje === estado.receita.dataProva;
    const avisoDescanso = ehHojeEstudo || diaDaProvaReceita ? "" :
      `<p style="font-size:14px;color:var(--text-3);margin:0 0 6px">Hoje é folga no seu plano. Este é o próximo dia de estudo:</p>`;

    // constância: 4 semanas alinhadas por dia da semana (domingo a sábado)
    const domingoAtual = S.addDiasISO(hoje, -new Date(hoje + "T00:00:00").getDay());
    let heat = "";
    for (let i = 0; i < 28; i++) {
      const iso = S.addDiasISO(domingoAtual, i - 21);
      if (iso > hoje) { heat += `<span style="visibility:hidden"></span>`; continue; }
      const lvl = intensidade(minutosDoDia(iso));
      heat += `<span class="${lvl ? "h" + lvl : ""}${iso === hoje ? " hoje" : ""}" title="${iso.slice(8)}/${iso.slice(5, 7)}"></span>`;
    }
    const ini = inicioSemana(hoje);
    let semanaMin = 0;
    for (let iso = ini; iso <= hoje; iso = S.addDiasISO(iso, 1)) semanaMin += minutosDoDia(iso);
    const metaSemana = Math.max(1, rec ? estado.perfil.minutosDia.reduce((a, b) => a + b, 0) : meta * estado.perfil.diasEstudo.length);
    const pctSemana = Math.min(100, Math.round((semanaMin / metaSemana) * 100));

    // últimos 7 dias
    const dias7 = [];
    for (let i = 6; i >= 0; i--) {
      const iso = S.addDiasISO(hoje, -i);
      dias7.push({ iso, min: minutosDoDia(iso), dow: new Date(iso + "T00:00:00").getDay() });
    }
    const maxMin = Math.max(meta, ...dias7.map((d) => d.min), 1);
    const semanaHTML = dias7.map((d) => `
      <div class="col${d.iso === hoje ? " hoje" : ""}" title="${fmtMin(d.min)}">
        <div class="bar-v" style="height:${Math.max(4, Math.round((d.min / maxMin) * 100))}%"></div>
        <span>${"DSTQQSS"[d.dow]}</span>
      </div>`).join("");

    // acertos por matéria
    const porMat = Object.entries(acertosPorMateria()).sort((a, b) => b[1].q - a[1].q).slice(0, 5);
    const acertosHTML = porMat.length
      ? porMat.map(([n, x]) => `
          <div class="ac-row"><span>${esc(n)}</span><span><span class="n">${x.a}/${x.q}</span> <span class="pct">${Math.round((x.a / x.q) * 100)}%</span></span></div>`).join("")
      : `<div class="empty" style="font-size:16px">Responda questões na aba ✏️ Questões pra ver aqui.</div>`;

    const revsHTML = revs.length
      ? revs.slice(0, 4).map((r) => {
          const n = nomeTopico(r.topicoId);
          return `<div class="task"><div class="txt"><span class="mat">${esc(n.mat)}</span>${esc(n.top)}</div></div>`;
        }).join("")
      : `<div class="empty" style="font-size:16px">Sem revisões pra hoje.</div>`;
    const erradasHTML = estado.qErradas.length
      ? `<button class="btn" id="dash-erradas" style="width:100%;margin-top:10px">✏️ Refazer ${estado.qErradas.length} ${estado.qErradas.length === 1 ? "questão errada" : "questões erradas"}</button>`
      : "";

    const progHTML = prog.porMateria.map((p) => `
        <div class="row-prog">
          <span class="nome">${esc(p.nome)}</span>
          <span class="bar"><span style="width:${p.pct}%"></span></span>
          <span class="pct">${p.pct}%</span>
        </div>`).join("");

    el("view-hoje").innerHTML = `
      <div class="dash-head">
        <h1 class="saudacao">Oi, ${nome}!</h1>
        <img class="capa-mini" id="capa-mini" src="img/capa.jpg" alt="Capa do caderno" />
      </div>
      <div class="tiles">
        <div class="tile"><div class="lbl">hoje</div><div class="val">${fmtMin(hojeMin)}</div></div>
        <div class="tile"><div class="lbl">média 7 dias ${hlp("media")}</div><div class="val">${fmtMin(media7)}</div></div>
        <div class="tile"><div class="lbl">acertos ${hlp("acertos")}</div><div class="val">${ac.pct == null ? "—" : ac.pct + "<small>%</small>"}</div></div>
        <div class="tile"><div class="lbl">edital ${hlp("progresso")}</div><div class="val">${prog.geral}<small>%</small></div></div>
      </div>
      <div class="dash-grid">
        <div class="card">
          <h3>Plano recomendado de hoje <span style="font-family:var(--f-hand);font-size:17px;color:var(--text-2)">(${feitos}/${itens.length}${rec ? ` · ${fmtMin(totalMin)}` : ""})</span> ${hlp(rec ? "hojeReceita" : "hoje")}</h3>
          ${avisoDescanso}
          ${tarefasHTML}
        </div>
        <div class="card">
          <h3>Constância ${hlp("sequencia")}</h3>
          <div class="heat-dow">${["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span>${x}</span>`).join("")}</div>
          <div class="heat">${heat}</div>
          <div class="meta-lbl">🔥 ${streakDias()} ${streakDias() === 1 ? "dia seguido" : "dias seguidos"}</div>
          <div class="meta-lbl">meta da semana · ${fmtMin(semanaMin)} de ${fmtMin(metaSemana)}</div>
          <div class="bar"><span style="width:${pctSemana}%"></span></div>
        </div>
      </div>
      <div class="dash-row3">
        <div class="card">
          <h3>Revisões de hoje ${hlp("revisoes")}</h3>
          ${revsHTML}
          ${erradasHTML}
        </div>
        <div class="card">
          <h3>Últimos 7 dias</h3>
          <div class="week">${semanaHTML}</div>
          <div class="meta-lbl" style="margin-top:8px">total: ${fmtMin(minutosUltimosDias(7))}</div>
        </div>
        <div class="card">
          <h3>Acertos por matéria</h3>
          ${acertosHTML}
        </div>
      </div>
      <div class="card">
        <h3>Progresso no edital · ${prog.geral}% ${hlp("progresso")}</h3>
        ${progHTML}
      </div>
    `;

    // marcar / desmarcar tarefa (o check fica marcado no dia)
    el("view-hoje").querySelectorAll(".task[data-top]").forEach((node) => {
      node.querySelector(".box").addEventListener("click", () => {
        toggleTopicoPlano(node.dataset.top);
      });
    });
    el("view-hoje").querySelectorAll(".task[data-x]").forEach((node) => {
      const id = node.dataset.x;
      node.querySelector(".box").addEventListener("click", () => toggleExtra(id));
      node.querySelector(".txt").addEventListener("click", () => {
        if (id.startsWith("x:revisar:")) modalRevisaoSemana(id.slice(10));
        else if (id.startsWith("x:questoes:")) irPara("revisoes");
        else irPara("discursiva");
      });
    });
    const be = el("dash-erradas");
    if (be) be.addEventListener("click", () => { irPara("questoes"); iniciarSessaoQuestoes(true); });
    el("capa-mini").addEventListener("click", () => mostrarCapa(null));
  }

  function etiquetasTopico(t) {
    let h = "";
    if (t.prova) h += ` <span class="tagp p-${t.prova}">${PROVA_LBL[t.prova]}</span>`;
    if (t.inc === "alta") h += ` <span class="tagp inc">cai muito</span>`;
    if (t.inc === "baixa") h += ` <span class="tagp leve">leitura rápida</span>`;
    if (t.sh) h += ` <span class="tagp leve">sem histórico</span>`;
    return h;
  }
  function toggleExtra(id) {
    const f = estado.discursiva.feitos;
    if (f[id]) delete f[id]; else f[id] = true;
    salvar();
    renderHoje();
  }
  function modalRevisaoSemana(iso) {
    const ini = inicioSemana(iso);
    const lista = [];
    estado.materias.forEach((m) => m.topicos.forEach((t) => {
      if (t.status === "concluido" && t.estudadoEm && t.estudadoEm >= ini && t.estudadoEm <= iso) lista.push({ m, t });
    }));
    const corpo = lista.length
      ? lista.map(({ m, t }) => `<div class="dia-item"><span class="mat">${esc(m.nome)}</span>${esc(t.nome)}</div>`).join("")
      : `<p class="dica">Nenhum tópico concluído nesta semana ainda.</p>`;
    const bg = abrirModal(`<h3>Revisão da semana</h3>
      <p class="sub">Releia seus resumos, refaça questões erradas (aba Questões) e faça as revisões da aba Revisões. Tópicos que você concluiu nesta semana:</p>
      <div style="max-height:50vh;overflow:auto">${corpo}</div>
      <button class="btn primary" id="info-ok" style="width:100%;margin-top:12px">Fechar</button>`);
    bg.querySelector("#info-ok").addEventListener("click", fecharModal);
  }

  function toggleTopicoPlano(topId) {
    for (const m of estado.materias) {
      const t = m.topicos.find((x) => x.id === topId);
      if (!t) continue;
      if (t.status === "concluido") {
        // desmarcar: volta a pendente e remove as revisões ainda não feitas desse tópico
        t.status = "estudando";
        t.estudadoEm = null;
        cancelarRevisoes(topId);
      } else {
        t.status = "concluido";
        t.estudadoEm = S.hojeISO();
        agendarRevisoes(t.id, m.id);
      }
      salvar();
      renderHoje();
      return;
    }
  }

  /* ============================ EDITAL E PROVA (pós-edital) =============== */
  function diasEstudoAte(isoFim) {
    let n = 0;
    for (let iso = S.hojeISO(); iso < isoFim; iso = S.addDiasISO(iso, 1)) {
      if (estado.perfil.diasEstudo.includes(new Date(iso + "T00:00:00").getDay())) n++;
    }
    return n;
  }
  function atualizarChip() {
    const chip = el("chip-prova");
    if (!chip) return;
    const c = estado.concurso, d = diasAteProva();
    let txt = c.posEdital ? "edital publicado" : "edital em breve";
    if (d != null) txt = d > 1 ? `faltam ${d} dias` : d === 1 ? "prova amanhã!" : d === 0 ? "prova hoje! boa sorte" : "prova realizada";
    const rv = estado.receita && estado.receita.ativo && R ? estado.receita : null;
    const chipR = el("chip-receita");
    if (rv) txt = "SEFAZ · " + (d == null ? "sem data" : txt);
    chip.textContent = txt;
    chip.title = "Toque para informar o edital e a data da prova";
    if (chipR) {
      const dr = rv ? Math.round((new Date(rv.dataProva + "T00:00:00") - new Date(S.hojeISO() + "T00:00:00")) / 864e5) : null;
      chipR.hidden = !rv || dr < 0;
      if (rv && dr >= 0) chipR.textContent = dr > 1 ? `Receita · faltam ${dr} dias` : dr === 1 ? "Receita · prova amanhã!" : "Receita · prova hoje!";
    }
  }
  function cardProvaHTML() {
    const c = estado.concurso, d = diasAteProva();
    const fase = c.posEdital ? "Pós-edital" : "Pré-edital";
    let corpo;
    if (d == null) {
      corpo = `<p class="dica" style="margin:0">${c.posEdital ? "Edital publicado. Informe a data da prova pra ligar a contagem regressiva e o ajuste de ritmo." : "Ainda sem edital da Cesgranrio: o plano usa a prova FGV 2022 como referência. Quando sair, informe aqui a data da prova."}</p>`;
    } else if (d < 0) {
      corpo = `<p class="dica" style="margin:0">A prova foi em ${c.dataProva.slice(8)}/${c.dataProva.slice(5, 7)}. Torcendo por você! 🍀</p>`;
    } else {
      const pend = ordenarPendentes().length;
      const dias = diasEstudoAte(c.dataProva);
      const precisa = dias ? Math.ceil(pend / dias) : pend;
      const ok = precisa <= estado.perfil.topicosPorDia;
      corpo = `
        <div class="prova-cont"><span class="num">${d}</span><span>${d === 1 ? "dia" : "dias"} até a prova<br><small>${dias} dias de estudo no seu plano · ${pend} tópicos pendentes</small></span></div>
        <p class="dica" style="margin:8px 0 0">${pend === 0 ? "Edital todo concluído! Agora é revisão e questões. 💪"
          : ok ? `✅ No ritmo atual (${estado.perfil.topicosPorDia} tópicos/dia) dá pra cobrir o edital antes da prova.`
          : `⚠️ Pra cobrir o edital até a prova, precisa de <strong>${precisa} tópicos por dia</strong> (hoje: ${estado.perfil.topicosPorDia}).`}</p>
        ${!ok && pend ? `<button class="btn" id="prova-ajustar" style="width:100%;margin-top:10px">Ajustar pra ${precisa} tópicos/dia</button>` : ""}`;
    }
    return `<div class="card">
      <div class="sec-title" style="margin-top:0">Edital e prova <span class="chip" style="transform:none">${fase}</span></div>
      ${corpo}
      <button class="btn" id="prova-editar" style="width:100%;margin-top:10px">${d == null ? "Informar edital e data da prova" : "Alterar dados da prova"}</button>
    </div>`;
  }
  function modalProva() {
    const c = estado.concurso;
    const bg = abrirModal(`
      <h3>Edital e prova</h3>
      <p class="sub">Quando a Cesgranrio publicar o edital, marque aqui e informe a data da prova.</p>
      <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="p-edital" style="width:auto" ${c.posEdital ? "checked" : ""} /> O edital já foi publicado</label>
      <label>Data da prova</label><input type="date" id="p-data" value="${c.dataProva || ""}" />
      <label>Nota de corte esperada, em % (opcional)</label><input type="number" id="p-corte" min="0" max="100" value="${c.notaCorte || ""}" placeholder="ex.: 70" />
      <p class="dica">O conteúdo das matérias será atualizado pelo edital oficial numa próxima versão do app.</p>
      ${estado.receita && estado.receita.ativo ? `<p class="dica">Regra combinada com a Receita: prova da SEFAZ antes de 21/03 → foco total na SEFAZ; até 1 mês depois → a Bahia sobe pra 30%; mais tarde → segue a divisão normal até 21/03.</p>` : ""}
      <p class="erro-form" id="p-erro"></p>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>`);
    bg.querySelector("#mod-cancel").onclick = fecharModal;
    bg.querySelector("#mod-ok").onclick = () => {
      const data = bg.querySelector("#p-data").value;
      const corte = bg.querySelector("#p-corte").value.trim();
      if (corte && !(+corte >= 0 && +corte <= 100)) { bg.querySelector("#p-erro").textContent = "A nota de corte precisa estar entre 0 e 100."; return; }
      c.posEdital = bg.querySelector("#p-edital").checked;
      c.dataProva = data || null;
      c.notaCorte = corte ? Math.round(+corte) : null;
      replanejarHoje();
      salvar(); fecharModal(); atualizarChip();
      const ativa = document.querySelector(".view.active");
      if (ativa) irPara(ativa.id.replace("view-", ""));
      toast("Dados da prova salvos!");
    };
  }

  /* ============================ TELA: CRONOGRAMA ========================== */
  function renderCronograma() {
    if (modoReceita()) return renderCronogramaReceita();
    const p = estado.perfil;
    const sit = situacaoMaterias();
    const SIT = { estudando: ["▶ estudando agora", "s-estudando"], fila: ["na fila", "s-fila"], concluida: ["✓ concluída", "s-concluida"] };
    const GRUPOS = [
      ["maxima", "Prioridade máxima", "estuda primeiro, em rodízio"],
      ["alta", "Prioridade alta", "entra quando uma máxima terminar"],
      ["media", "Prioridade média", "entra depois das altas"],
      ["baixa", "Prioridade baixa", "fica pro final"],
    ];
    const linha = (m) => {
      const tops = topicosSefaz(m);
      const tot = tops.length, feitos = tops.filter((t) => t.status === "concluido").length;
      const [rot, cls] = SIT[sit[m.id]];
      const tier = prioridadeEfetiva(m);
      return `
        <div class="mat-row" data-mid="${m.id}">
          <span class="grip" title="Arraste para mudar a ordem ou o grupo">⣿</span>
          <span class="nome">${esc(m.nome)}<span class="mat-sit ${cls}">${rot} · ${feitos}/${tot}</span></span>
          <button class="badge ${tier}" data-mat="${m.id}">${TIER_LABEL[tier]}</button>
        </div>`;
    };
    const ordenadas = materiasOrdenadas();
    const gruposHTML = GRUPOS.map(([tier, titulo, sub]) => {
      const ms = ordenadas.filter((m) => prioridadeEfetiva(m) === tier);
      return `<div class="tier-head tier-${tier}">${titulo} <small>· ${sub}</small></div>
        <div class="mat-lista" data-tier="${tier}">${ms.map(linha).join("") || '<div class="mat-vazio">arraste uma matéria pra cá</div>'}</div>`;
    }).join("");

    const diasTxt = p.diasEstudo.length === 7 ? "Todos" : p.diasEstudo.map((d) => DIAS_NOME[d]).join(" ");
    const dias = planoProximosDias(7);
    const ciclo = p.modo === "ciclo";
    const proxHTML = dias.length && dias.some((d) => d.itens.length) ? dias.map((d, i) => `
      <div class="dia-plano${d.hoje ? " dia-hoje" : ""}">
        <div class="dia-cab">${ciclo ? `${i + 1}ª sessão${d.hoje ? " · hoje" : ""}` : `${DIAS_NOME[d.dow]} · ${d.iso.slice(8)}/${d.iso.slice(5, 7)}${d.hoje ? " · hoje" : ""}`}</div>
        ${d.itens.length ? d.itens.map((it) => `<div class="dia-item${it.top.status === "concluido" ? " feito" : ""}"><span class="mat">${esc(it.mat.nome)}</span>${esc(it.top.nome)}</div>`).join("") : '<div class="dia-item">livre</div>'}
      </div>`).join("") : '<div class="empty">Edital concluído 🎉</div>';

    el("view-cronograma").innerHTML = `
      <div class="banner">📌 Este é o seu <strong>cronograma recomendado</strong>. Primeiro as matérias de <strong>prioridade máxima</strong>; quando uma termina, entra a próxima da fila. Tudo aqui é ajustável por você.</div>
      ${cardProvaHTML()}
      ${estado.receita && R ? `<div class="card"><div class="sec-title" style="margin-top:0">Receita Federal</div>
        <p class="dica" style="margin:0">${esc(faseReceita().motivo)}</p>
        ${!estado.receita.ativo && S.hojeISO() <= estado.receita.dataProva ? `<button class="btn" id="rec-ligar" style="width:100%;margin-top:10px">Ligar o modo Receita de novo</button>` : ""}</div>` : ""}
      <div class="sec-title">Modo de estudo ${hlp("modo")}</div>
      <div class="seg">
        <button data-modo="ciclo" class="${ciclo ? "on" : ""}">Ciclo de Estudos</button>
        <button data-modo="semanal" class="${!ciclo ? "on" : ""}">Cronograma Semanal</button>
      </div>
      <div class="grid-2">
        <div class="col">
          <div class="card">
            <div class="sec-title" style="margin-top:0">Ordem de estudo ${hlp("prioridade")}</div>
            <p class="dica">👆 Toque na etiqueta pra mudar a prioridade, ou arraste pelo ⣿ pra mudar a ordem e o grupo. O plano muda na hora.</p>
            ${gruposHTML}
          </div>
        </div>
        <div class="col">
          <div class="sec-title">Seu ritmo — personalize ${hlp("ritmo")}</div>
          <div class="config">
            <button class="cfg" id="cfg-horas"><div class="k">Horas/dia</div><div class="v">${fmtMin(p.horasPorDiaMin)}</div></button>
            <button class="cfg" id="cfg-dias"><div class="k">Dias</div><div class="v">${diasTxt}</div></button>
            <button class="cfg" id="cfg-top"><div class="k">Tóp/dia</div><div class="v">${p.topicosPorDia}</div></button>
          </div>
          <div class="estimativa">🏁 No seu ritmo, cobre o edital em <strong>~${estimativaSemanas()} semanas</strong> ${hlp("estimativa")}</div>
          <div class="card"><h3>${ciclo ? "Próximas sessões" : "Próximos dias de estudo"}</h3>${proxHTML}</div>
        </div>
      </div>
    `;

    const aplicar = (msg) => { replanejarHoje(); salvar(); renderCronograma(); if (msg) toast(msg); };
    // edital e prova
    el("prova-editar").addEventListener("click", modalProva);
    const rl = el("rec-ligar");
    if (rl) rl.addEventListener("click", () => { estado.receita.ativo = true; replanejarHoje(); salvar(); atualizarChip(); renderCronograma(); toast("Modo Receita ligado."); });
    const pa = el("prova-ajustar");
    if (pa) pa.addEventListener("click", () => {
      const dd = diasEstudoAte(estado.concurso.dataProva);
      estado.perfil.topicosPorDia = Math.max(1, Math.ceil(ordenarPendentes().length / Math.max(1, dd)));
      aplicar(`Ritmo ajustado: ${estado.perfil.topicosPorDia} tópicos por dia.`);
    });
    // trocar modo
    el("view-cronograma").querySelectorAll(".seg button").forEach((b) =>
      b.addEventListener("click", () => { estado.perfil.modo = b.dataset.modo; salvar(); renderCronograma(); })
    );
    // escolher prioridade (seletor claro)
    el("view-cronograma").querySelectorAll(".badge[data-mat]").forEach((b) =>
      b.addEventListener("click", () => modalPrioridade(b.dataset.mat))
    );
    // config
    el("cfg-horas").addEventListener("click", modalHoras);
    el("cfg-top").addEventListener("click", () =>
      modalNumero("Tópicos por dia de estudo", "Quantos tópicos entram em cada dia do plano.", estado.perfil.topicosPorDia, 1, (v) => {
        estado.perfil.topicosPorDia = v; aplicar("Plano atualizado.");
      })
    );
    el("cfg-dias").addEventListener("click", editarDias);

    // arrastar: muda a ordem e, soltando em outro grupo, muda a prioridade
    if (window.Sortable) {
      const listas = [...el("view-cronograma").querySelectorAll(".mat-lista")];
      listas.forEach((lista) => window.Sortable.create(lista, {
        group: "materias",
        handle: ".grip",
        draggable: ".mat-row",
        animation: 150,
        onEnd: () => {
          let n = 0;
          listas.forEach((l) => l.querySelectorAll(".mat-row").forEach((r) => {
            const m = estado.materias.find((x) => x.id === r.dataset.mid);
            if (m) { m.prioridade = l.dataset.tier; m.ordem = n++; }
          }));
          aplicar("Ordem atualizada — o plano já mudou.");
        },
      }));
    }
  }

  /* ============================ CRONOGRAMA: MODO RECEITA ================== */
  function dataBR(iso) { return iso ? `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : ""; }
  function diasAte(iso) { return Math.round((new Date(iso + "T00:00:00") - new Date(S.hojeISO() + "T00:00:00")) / 864e5); }
  function renderCronogramaReceita() {
    const fase = faseReceita();
    const div = fase.div;
    const r = estado.receita;
    const p = estado.perfil;
    const dr = diasAte(r.dataProva);
    const sz = estado.concurso.dataProva;
    const fila = filaReceita();
    // estimativa: minutos de tópicos que cabem até a prova x minutos pendentes
    let livre = 0;
    for (let iso = S.hojeISO(); iso < r.dataProva; iso = S.addDiasISO(iso, 1)) {
      livre += Math.max(0, capDia(iso) - extrasDoDia(iso).reduce((a, i) => a + i.min, 0));
    }
    const pend = fila.reduce((a, x) => a + x.min, 0);
    const cobre = pend ? Math.min(100, Math.round((livre / pend) * 100)) : 100;

    const barra = ["comum", "ba", "receita"].map((g) => div[g] ? `<div class="db-${g}" style="width:${div[g]}%">${div[g] >= 25 ? { comum: "comum", ba: "BA", receita: "Receita" }[g] + " " : ""}${div[g]}%</div>` : "").join("");
    const linha = (m) => {
      const tops = m.topicos;
      const feitos = tops.filter((t) => t.status === "concluido").length;
      const prox = grupoDe(m) === "pausada" ? null : topicosReceitaOrdenados(m)[0];
      return `<div class="mat-row" data-mr="${m.id}">
          <span class="nome">${esc(m.nome)}<span class="mat-sit">${feitos}/${tops.length} tópicos${prox ? ` · próximo: ${esc(prox.nome)}` : ""}</span></span>
          <button class="badge media" data-mr="${m.id}">ver</button>
        </div>`;
    };
    const grupos = ["comum", "ba", "receita", "pausada"].map((g) => {
      const ms = estado.materias.filter((m) => grupoDe(m) === g)
        .sort((a, b) => (g === "pausada" ? 0 : pesoReceita(b) - pesoReceita(a)) || a.ordem - b.ordem);
      if (!ms.length) return "";
      return `<div class="tier-head tier-${g}">${GRUPO_LABEL[g]}${div[g] != null ? ` <small>· ${div[g]}% do tempo</small>` : ""}</div>${ms.map(linha).join("")}`;
    }).join("");
    const dias = planoProximosDias(7);
    const itemDia = (it) => it.tipo === "x"
      ? `<div class="dia-item${it.feito ? " feito" : ""}"><span class="mat">${esc(it.titulo)} · ${fmtMin(it.min)}</span>${esc(it.sub)}</div>`
      : `<div class="dia-item${it.top.status === "concluido" ? " feito" : ""}"><span class="mat">${esc(it.mat.nome)} · ${fmtMin(it.min)}</span>${esc(it.top.nome)}</div>`;
    const proxHTML = dias.map((d) => `
      <div class="dia-plano${d.hoje ? " dia-hoje" : ""}">
        <div class="dia-cab">${DIAS_NOME[d.dow]} · ${d.iso.slice(8)}/${d.iso.slice(5, 7)}${d.hoje ? " · hoje" : ""}</div>
        ${d.itens.length ? d.itens.map(itemDia).join("") : '<div class="dia-item">livre</div>'}
      </div>`).join("");
    const minTxt = (() => {
      const m = p.minutosDia;
      const iguais = m.slice(0, 6).every((x) => x === m[0]);
      return iguais ? `${fmtMin(m[0])} · sáb ${fmtMin(m[6])}` : `${fmtMin(m.reduce((a, b) => a + b, 0))}/sem`;
    })();

    el("view-cronograma").innerHTML = `
      <div class="banner">📌 Modo <strong>SEFAZ + Receita</strong> até ${dataBR(r.dataProva)}. O tempo é dividido entre a base comum, a Bahia e as matérias só da Receita; dentro de cada matéria vem primeiro o que mais cai na FGV.</div>
      <div class="card">
        <div class="sec-title" style="margin-top:0">As duas provas</div>
        <div class="provas2">
          <div class="prova-box"><b>Receita Federal</b><span class="num">${dr}</span> ${dr === 1 ? "dia" : "dias"} · ${dataBR(r.dataProva)}</div>
          <div class="prova-box"><b>SEFAZ-BA</b>${sz ? `<span class="num">${diasAte(sz)}</span> dias · ${dataBR(sz)}` : `<span class="sem">sem data ainda</span>`}</div>
        </div>
        <p class="dica" style="margin:10px 0 0">${esc(fase.motivo)}</p>
        <button class="btn" id="prova-editar" style="width:100%;margin-top:10px">${sz ? "Alterar dados da prova da SEFAZ" : "Informar a data da prova da SEFAZ"}</button>
      </div>
      <div class="grid-2">
        <div class="col">
          <div class="card">
            <div class="sec-title" style="margin-top:0">Divisão do tempo ${hlp("divisao")}</div>
            <div class="div-bar">${barra}</div>
            <button class="btn" id="div-ajustar" style="width:100%;margin:10px 0 4px">Ajustar a divisão</button>
            <p class="dica">Toque numa matéria pra ver os tópicos na ordem do que mais cai ou mudar o bloco dela.</p>
            ${grupos}
          </div>
        </div>
        <div class="col">
          <div class="sec-title">Seu ritmo ${hlp("ritmoReceita")}</div>
          <div class="config">
            <button class="cfg" id="cfg-minutos"><div class="k">Horas/dia</div><div class="v">${minTxt}</div></button>
            <button class="cfg" id="cfg-sessao"><div class="k">Sessão</div><div class="v">${p.sessaoMin}min</div></button>
            <button class="cfg" id="cfg-rec-off"><div class="k">Modo</div><div class="v">Receita</div></button>
          </div>
          <div class="estimativa">🏁 ${pend === 0 ? "Todos os tópicos concluídos! Agora é revisão e questões." : cobre >= 100
            ? `No seu ritmo, dá pra passar por <strong>todos os tópicos</strong> até a prova da Receita.`
            : `No seu ritmo, até a prova dá pra passar por <strong>~${cobre}%</strong> do que falta. Como a fila começa pelo que mais cai, o que pode ficar de fora é o que quase não cai.`} ${hlp("estimativaReceita")}</div>
          <div class="card"><h3>Próximos dias</h3>${proxHTML}</div>
        </div>
      </div>`;

    const aplicar = (msg) => { replanejarHoje(); salvar(); renderCronograma(); atualizarChip(); if (msg) toast(msg); };
    el("prova-editar").addEventListener("click", modalProva);
    el("div-ajustar").addEventListener("click", () => modalDivisao(aplicar));
    el("cfg-minutos").addEventListener("click", () => modalMinutosDia(aplicar));
    el("cfg-sessao").addEventListener("click", () =>
      modalNumero("Tamanho da sessão (minutos)", "Quanto tempo cada tópico ocupa no plano. Os de leitura rápida ficam com 15 minutos.", p.sessaoMin, 20, (v) => {
        p.sessaoMin = v; aplicar("Plano atualizado.");
      }));
    el("cfg-rec-off").addEventListener("click", () => {
      const bg = abrirModal(`<h3>Desligar o modo Receita?</h3>
        <p class="sub">O plano volta a ser só da SEFAZ (prioridades e tópicos por dia). Nada do que você estudou se perde, e dá pra ligar de novo no Cronograma.</p>
        <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Desligar</button></div>`);
      bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
      bg.querySelector("#mod-ok").addEventListener("click", () => { estado.receita.ativo = false; fecharModal(); aplicar("Modo Receita desligado."); });
    });
    el("view-cronograma").querySelectorAll("[data-mr]").forEach((n) =>
      n.addEventListener("click", (e) => { e.stopPropagation(); modalMateriaReceita(n.dataset.mr, aplicar); }));
  }
  function modalDivisao(aplicar) {
    const d = estado.receita.divisao;
    const bg = abrirModal(`<h3>Divisão do tempo</h3>
      <p class="sub">Quanto do tempo de tópicos vai pra cada bloco até a prova da Receita. Precisa somar 100%.</p>
      <label>Base comum (as duas provas), %</label><input type="number" id="dv-comum" min="0" max="100" value="${d.comum}" />
      <label>Legislação da Bahia, %</label><input type="number" id="dv-ba" min="0" max="100" value="${d.ba}" />
      <label>Só da Receita, %</label><input type="number" id="dv-receita" min="0" max="100" value="${d.receita}" />
      <p class="dica">Combinado inicial: 50 / 15 / 35. Se a prova da SEFAZ for marcada até 1 mês depois da Receita, a Bahia sobe sozinha pra 30%.</p>
      <p class="erro-form" id="dv-erro"></p>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>`);
    bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
    bg.querySelector("#mod-ok").addEventListener("click", () => {
      const v = (k) => Math.round(+bg.querySelector("#dv-" + k).value || 0);
      const nv = { comum: v("comum"), ba: v("ba"), receita: v("receita") };
      if (Object.values(nv).some((x) => x < 0) || nv.comum + nv.ba + nv.receita !== 100) {
        bg.querySelector("#dv-erro").textContent = `A soma precisa dar 100% (está em ${nv.comum + nv.ba + nv.receita}%).`;
        return;
      }
      estado.receita.divisao = nv;
      fecharModal();
      aplicar("Divisão atualizada — o plano já mudou.");
    });
  }
  function modalMinutosDia(aplicar) {
    const m = estado.perfil.minutosDia.slice();
    const campos = DIAS_NOME.map((d, i) => `<div class="min-dia"><span>${d}</span><input type="number" min="0" max="720" step="15" data-i="${i}" value="${m[i]}" /></div>`).join("");
    const bg = abrirModal(`<h3>Minutos de estudo por dia</h3>
      <p class="sub">Combinado: 3h (180 min) de domingo a sexta e 5h (300 min) no sábado. Coloque 0 no dia de folga.</p>
      <div class="min-grid">${campos}</div>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>`);
    bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
    bg.querySelector("#mod-ok").addEventListener("click", () => {
      bg.querySelectorAll("input[data-i]").forEach((inp) => { m[+inp.dataset.i] = Math.max(0, Math.min(720, Math.round(+inp.value || 0))); });
      estado.perfil.minutosDia = m;
      fecharModal();
      aplicar("Horários atualizados — o plano já mudou.");
    });
  }
  function modalMateriaReceita(matId, aplicar) {
    const m = estado.materias.find((x) => x.id === matId);
    if (!m) return;
    const g = grupoDe(m);
    const ordem = [...topicosReceitaOrdenados(m), ...m.topicos.filter((t) => t.status === "concluido")];
    const lista = ordem.map((t, i) => `<div class="dia-item${t.status === "concluido" ? " feito" : ""}">${t.status === "concluido" ? "✓" : i + 1 + "."} ${esc(t.nome)}${etiquetasTopico(t)}</div>`).join("");
    const botoes = ["comum", "ba", "receita", "pausada"].map((k) => `<button data-g="${k}" class="${g === k ? "on" : ""}">${GRUPO_LABEL[k]}</button>`).join("");
    const bg = abrirModal(`<h3>${esc(m.nome)}</h3>
      <p class="sub">Ordem de estudo: pré-requisitos, depois o que mais cai na FGV. "Leitura rápida" = assunto que quase não cai (15 min).</p>
      <div style="max-height:42vh;overflow:auto;margin-bottom:12px">${lista}</div>
      <p class="dica">Bloco desta matéria no plano:</p>
      <div class="pick">${botoes}</div>`);
    bg.querySelectorAll(".pick button").forEach((b) => b.addEventListener("click", () => {
      m.grupo = b.dataset.g;
      fecharModal();
      aplicar("Matéria movida — o plano já mudou.");
    }));
  }

  /* ============================ TELA: DISCURSIVA ========================== */
  let discTick = null;
  function semanaDoTema(n) { return S.addDiasISO(R.inicioDisc, n * 7); }
  function notaDoTema(n) { return (estado.discursiva.notas || []).find((x) => x.n === n); }
  function espelhoCompleto(tema) { return [...tema.espelho, ["Língua e estrutura: texto coeso e fluente, de 20 a 30 linhas, sem copiar o enunciado", 6]]; }
  function textoCorrecao(n) {
    const tema = R.TEMAS[n];
    return `Corrija minha resposta discursiva como a banca FGV corrigiria (concurso Receita Federal, Analista-Tributário).

TEMA: ${tema.titulo} (${tema.area})

ENUNCIADO: ${tema.enunciado}

ESPELHO DO APP (itens esperados, total de 30 pontos):
${espelhoCompleto(tema).map(([i, p]) => `- ${i} (${p} pts)`).join("\n")}

CRITÉRIOS DO EDITAL: nota de 0 a 30 e mínimo de 15. Avaliam o conteúdo e o domínio do tema, a coerência e a fluência do texto. Perde pontos: fugir parcialmente do tema, responder de forma incompleta, divagar, copiar o enunciado. Nota zero: em branco, ilegível ou fora do espaço. Tamanho: 20 a 30 linhas.

Minha resposta está na foto anexada (escrita à mão, como na prova).

Me devolva: 1) a nota de cada item do espelho e o total de 0 a 30; 2) onde perdi pontos, citando minhas linhas; 3) os erros de português que pesam na fluência; 4) uma resposta modelo de 20 a 30 linhas.`;
  }
  function copiarCorrecao(n) {
    const txt = textoCorrecao(n);
    const fallback = () => {
      const bg = abrirModal(`<h3>Pedido de correção</h3><p class="sub">Copie o texto abaixo e cole no chat do Claude junto com a foto da sua resposta.</p>
        <textarea id="corr-txt" style="width:100%;height:40vh">${esc(txt)}</textarea>
        <button class="btn primary" id="info-ok" style="width:100%;margin-top:10px">Fechar</button>`);
      const ta = bg.querySelector("#corr-txt"); ta.focus(); ta.select();
      bg.querySelector("#info-ok").addEventListener("click", fecharModal);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast("Pedido copiado! Cole no chat do Claude junto com a foto da resposta."), fallback);
    } else fallback();
  }
  function modalNotaDisc(n) {
    const atual = notaDoTema(n);
    const bg = abrirModal(`<h3>Nota da discursiva</h3><p class="sub">${esc(R.TEMAS[n].titulo)} · de 0 a 30 (mínimo para passar: 15)</p>
      <input type="number" id="dn-nota" min="0" max="30" step="0.5" value="${atual ? atual.nota : ""}" placeholder="ex.: 18" />
      <label>Observação (opcional)</label><input type="text" id="dn-obs" value="${atual ? esc(atual.obs || "") : ""}" placeholder="ex.: esqueci a exceção do art. 133" />
      <p class="erro-form" id="dn-erro"></p>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>`);
    bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
    bg.querySelector("#mod-ok").addEventListener("click", () => {
      const v = +bg.querySelector("#dn-nota").value;
      if (bg.querySelector("#dn-nota").value === "" || isNaN(v) || v < 0 || v > 30) { bg.querySelector("#dn-erro").textContent = "A nota vai de 0 a 30."; return; }
      const d = estado.discursiva;
      d.notas = (d.notas || []).filter((x) => x.n !== n);
      d.notas.push({ id: "dn_" + n, n, nota: v, obs: bg.querySelector("#dn-obs").value.trim(), data: S.hojeISO() });
      d.feitos[`x:escrever:${S.addDiasISO(semanaDoTema(n), 6)}`] = true;
      if (d.escrita && d.escrita.n === n) d.escrita = null;
      salvar(); fecharModal(); renderDiscursiva();
      toast(v >= 15 ? "Nota salva! Acima do mínimo 💪" : "Nota salva. Bora subir essa no próximo domingo!");
    });
  }
  function modalTema(n, mostrarResposta) {
    const tema = R.TEMAS[n];
    const ini = semanaDoTema(n);
    const bg = abrirModal(`<h3>${esc(tema.titulo)}</h3>
      <p class="sub">Semana ${n + 1} · ${dataBR(ini).slice(0, 5)} a ${dataBR(S.addDiasISO(ini, 6)).slice(0, 5)} · ${esc(tema.area)}</p>
      <div style="max-height:55vh;overflow:auto">
        <p class="dica"><strong>Base legal:</strong> ${esc(tema.base)}</p>
        <p class="dica"><strong>Regras:</strong> ${esc(tema.regras)}</p>
        <p class="dica"><strong>Exceções:</strong> ${esc(tema.excecoes)}</p>
        ${mostrarResposta ? `<p class="dica"><strong>Enunciado:</strong> ${esc(tema.enunciado)}</p>
        <p class="dica"><strong>Espelho:</strong></p><ul class="disc-esp">${espelhoCompleto(tema).map(([i, p]) => `<li>${esc(i)} <b>${p} pts</b></li>`).join("")}</ul>` : `<p class="dica">O enunciado e o espelho aparecem quando você começar a escrita.</p>`}
      </div>
      <button class="btn primary" id="info-ok" style="width:100%;margin-top:10px">Fechar</button>`);
    bg.querySelector("#info-ok").addEventListener("click", fecharModal);
  }
  function renderDiscursiva() {
    if (discTick) { clearInterval(discTick); discTick = null; }
    const v = el("view-discursiva");
    if (!R || !estado.discursiva) { v.innerHTML = `<div class="empty">A discursiva faz parte do modo Receita.</div>`; return; }
    const hoje = S.hojeISO();
    const d = estado.discursiva;
    const sem = semanaDisc(hoje);
    const td = temaDaSemana(hoje);
    const n = td ? td.n : sem < 0 ? 0 : null; // antes de começar: mostra o tema 1
    let atualHTML;
    if (n == null) {
      atualHTML = `<div class="card"><h3>Semana de revisão</h3><p class="dica">Os temas acabaram. Releia os espelhos das semanas anteriores, principalmente onde sua nota foi mais baixa.</p></div>`;
    } else {
      const tema = R.TEMAS[n];
      const ini = semanaDoTema(n);
      const leituras = R.LEITURAS.map((f, k) => {
        const iso = S.addDiasISO(ini, k);
        const id = `x:ler:${iso}`;
        return `<div class="task ${d.feitos[id] ? "done" : ""}" data-x="${id}">
          <button class="box" aria-label="Marcar leitura">✓</button>
          <div class="txt"><span class="mat">${R.DIA_LEITURA[k]} · 15 min${iso === hoje ? " · hoje" : ""}</span>${esc(f(tema))}</div></div>`;
      }).join("");
      const esc_ = d.escrita && d.escrita.n === n ? d.escrita : null;
      const nota = notaDoTema(n);
      const comecou = !!esc_ || !!nota;
      atualHTML = `
        <div class="card">
          <div class="sec-title" style="margin-top:0">Semana ${n + 1} de ${R.TEMAS.length} · ${esc(tema.area)}${sem < 0 ? " · começa segunda" : ""}</div>
          <h3 style="margin-top:4px">${esc(tema.titulo)}</h3>
          <p class="dica"><strong>Base legal:</strong> ${esc(tema.base)}</p>
          ${leituras}
        </div>
        <div class="card">
          <h3>Domingo: escrever como na prova ${hlp("discursiva")}</h3>
          ${!comecou ? `<p class="dica">À mão, de 20 a 30 linhas, em até 50 minutos. O enunciado aparece quando você começar.</p>
            <button class="btn primary" id="disc-comecar" style="width:100%">Começar a escrita (50 min)</button>` : `
            <p class="dica"><strong>Enunciado:</strong> ${esc(tema.enunciado)}</p>
            ${esc_ && !nota ? `<div class="disc-timer" id="disc-timer"></div>` : ""}
            <div class="btn-row" style="flex-wrap:wrap">
              <button class="btn" id="disc-espelho" style="flex:1">Ver espelho</button>
              <button class="btn" id="disc-copiar" style="flex:1">Pedir correção</button>
              <button class="btn primary" id="disc-nota" style="flex:1">${nota ? `Nota: ${nota.nota}` : "Lançar nota"}</button>
            </div>
            <p class="dica" style="margin-top:8px">"Pedir correção" copia o pedido com o enunciado, o espelho e os critérios da banca. Cole no chat do Claude junto com a foto da sua resposta.</p>`}
        </div>`;
    }
    const notas = [...(d.notas || [])].sort((a, b) => a.n - b.n);
    const graf = notas.length ? `<div class="disc-graf">${notas.map((x) => `
        <div class="col" title="Semana ${x.n + 1}: ${x.nota}"><span class="v">${x.nota}</span><div class="bar-v${x.nota >= 15 ? " ok" : ""}" style="height:${Math.max(4, Math.round((x.nota / 30) * 100))}%"></div><span>S${x.n + 1}</span></div>`).join("")}
        <div class="linha15" title="mínimo 15"></div></div>`
      : `<div class="empty" style="font-size:16px">Suas notas aparecem aqui depois do primeiro domingo.</div>`;
    const todos = R.TEMAS.map((t, i) => {
      const ini = semanaDoTema(i);
      const nt = notaDoTema(i);
      return `<div class="mat-row" data-tema="${i}"><span class="nome">S${i + 1} · ${esc(t.titulo)}<span class="mat-sit">${dataBR(ini).slice(0, 5)} a ${dataBR(S.addDiasISO(ini, 6)).slice(0, 5)} · ${esc(t.area)}</span></span>
        <span class="badge ${nt ? (nt.nota >= 15 ? "alta" : "maxima") : "baixa"}">${nt ? nt.nota : i === n ? "agora" : "—"}</span></div>`;
    }).join("");

    v.innerHTML = `
      <div class="banner">✍️ Um tema por semana, alternando Tributário e Previdenciário (os que mais caem primeiro). De segunda a sexta, 15 minutos de leitura; no domingo, escrita como na prova.</div>
      <div class="grid-2">
        <div class="col">${atualHTML}</div>
        <div class="col">
          <div class="card"><h3>Suas notas <small style="font-family:var(--f-hand);color:var(--text-3)">(mínimo 15 de 30)</small></h3>${graf}</div>
          <div class="card"><h3>Todos os temas</h3>${todos}</div>
        </div>
      </div>`;

    v.querySelectorAll(".task[data-x]").forEach((node) => node.querySelector(".box").addEventListener("click", () => {
      const id = node.dataset.x;
      if (d.feitos[id]) delete d.feitos[id]; else d.feitos[id] = true;
      salvar(); renderDiscursiva();
    }));
    v.querySelectorAll("[data-tema]").forEach((node) => node.addEventListener("click", () => {
      const i = +node.dataset.tema;
      const passou = S.addDiasISO(semanaDoTema(i), 6) < hoje;
      modalTema(i, passou || !!notaDoTema(i) || (d.escrita && d.escrita.n === i));
    }));
    const bc = el("disc-comecar");
    if (bc) bc.addEventListener("click", () => { d.escrita = { n, inicio: Date.now() }; salvar(); renderDiscursiva(); });
    const be = el("disc-espelho"); if (be) be.addEventListener("click", () => modalTema(n, true));
    const bp = el("disc-copiar"); if (bp) bp.addEventListener("click", () => copiarCorrecao(n));
    const bn = el("disc-nota"); if (bn) bn.addEventListener("click", () => modalNotaDisc(n));
    const tm = el("disc-timer");
    if (tm && d.escrita) {
      const fim = d.escrita.inicio + R.discMin * 60000;
      const upd = () => {
        const node = el("disc-timer");
        if (!node) { clearInterval(discTick); discTick = null; return; }
        const rest = Math.max(0, Math.round((fim - Date.now()) / 1000));
        node.textContent = rest > 0 ? `⏱️ ${String(Math.floor(rest / 60)).padStart(2, "0")}:${String(rest % 60).padStart(2, "0")} restantes` : "⏱️ Tempo esgotado! Hora de corrigir.";
      };
      upd();
      discTick = setInterval(upd, 1000);
    }
  }

  function editarDias() {
    const sel = new Set(estado.perfil.diasEstudo);
    const botoes = DIAS_NOME.map((d, i) => `<button data-d="${i}" class="${sel.has(i) ? "on" : ""}">${d}</button>`).join("");
    const bg = abrirModal(`
      <h3>Dias de estudo</h3><p class="sub">Toque nos dias em que ela estuda.</p>
      <div class="daypick">${botoes}</div>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>
    `);
    bg.querySelectorAll(".daypick button").forEach((b) =>
      b.addEventListener("click", () => {
        const d = +b.dataset.d;
        if (sel.has(d)) sel.delete(d); else sel.add(d);
        b.classList.toggle("on");
      })
    );
    bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
    bg.querySelector("#mod-ok").addEventListener("click", () => {
      if (sel.size) { estado.perfil.diasEstudo = [...sel].sort(); replanejarHoje(); salvar(); renderCronograma(); }
      fecharModal();
    });
  }

  /* ============================ TELA: REGISTRAR =========================== */
  function renderRegistrar() {
    el("view-registrar").innerHTML = `
      <div class="grid-2">
        <div class="col">
          <div class="card">
            <h3>Cronômetro ${hlp("cronometro")}</h3>
            <div class="timer">
              <div class="big" id="timer-disp">00:00</div>
              <div class="ctrls">
                <button class="btn primary" id="t-start" style="width:auto">Iniciar</button>
                <button class="btn" id="t-zero">Zerar</button>
              </div>
            </div>
            <div id="t-salvar" style="display:none;margin-top:12px">
              ${selectMateriaTopico("t")}
              <label>Observação sobre a aula (opcional)</label>
              <textarea id="t-obs" rows="3" placeholder="ex.: aula 3 do Estratégia; revisar o art. 12-A; dúvida em substituição tributária"></textarea>
              <button class="btn ok" id="t-save" style="width:100%;margin-top:12px">Salvar sessão</button>
            </div>
          </div>
        </div>
        <div class="col">
          <div class="card">
            <h3>Lançamento manual ${hlp("manual")}</h3>
            ${selectMateriaTopico("m")}
            <label>Minutos estudados</label>
            <input type="number" id="m-min" min="0" placeholder="ex.: 40" />
            <div style="display:flex;gap:10px">
              <div style="flex:1"><label>Questões</label><input type="number" id="m-q" min="0" placeholder="0" /></div>
              <div style="flex:1"><label>Acertos</label><input type="number" id="m-a" min="0" placeholder="0" /></div>
            </div>
            <label>Observação sobre a aula (opcional)</label>
            <textarea id="m-obs" rows="3" placeholder="o que viu, o que ficou de dúvida, o que precisa revisar"></textarea>
            <label style="display:flex;align-items:center;gap:8px;margin-top:12px">
              <input type="checkbox" id="m-concluir" style="width:auto" /> marcar tópico como concluído
            </label>
            <button class="btn primary" id="m-save" style="margin-top:12px">Salvar lançamento</button>
          </div>
        </div>
      </div>
      <div class="card">
        <h3>Anotações das aulas ${hlp("anotacoes")}</h3>
        ${anotacoesHTML()}
      </div>
    `;
    ligarSelectMateriaTopico("t");
    ligarSelectMateriaTopico("m");

    // cronômetro (o mesmo do botão flutuante; continua rodando entre telas)
    atualizaTimer();
    el("t-start").addEventListener("click", toggleTimer);
    el("t-zero").addEventListener("click", zerarTimer);
    el("t-save").addEventListener("click", salvarSessaoTimer);

    // manual
    el("m-save").addEventListener("click", salvarManual);
    // editar uma anotação
    el("view-registrar").querySelectorAll("[data-editar-obs]").forEach((b) => b.addEventListener("click", () => editarObs(b.dataset.editarObs)));
  }

  function anotacoesHTML() {
    const com = estado.sessoes.filter((s) => (s.obs || "").trim()).slice().reverse().slice(0, 20);
    if (!com.length) return `<div class="empty" style="font-size:16px">Quando você escrever uma observação ao salvar uma aula, ela aparece aqui.</div>`;
    return com.map((s) => {
      const n = nomeTopico(s.topicoId);
      const extra = [s.minutos ? fmtMin(s.minutos) : "", s.questoes ? `${s.acertos || 0}/${s.questoes} questões` : ""].filter(Boolean).join(" · ");
      return `<div class="nota-aula">
        <div class="nota-cab"><span class="mat">${esc(n.mat)}</span><span class="nota-data">${s.data.slice(8)}/${s.data.slice(5, 7)}${extra ? " · " + extra : ""}</span></div>
        <div class="nota-top">${esc(n.top)}</div>
        <div class="nota-txt">${esc(s.obs)}</div>
        <button class="link-btn" data-editar-obs="${s.id}">editar</button>
      </div>`;
    }).join("");
  }
  function editarObs(id) {
    const s0 = estado.sessoes.find((x) => x.id === id);
    if (!s0) return;
    const bg = abrirModal(`<h3>Observação da aula</h3><p class="sub">${esc(nomeTopico(s0.topicoId).top)}</p>
      <textarea id="obs-txt" rows="5">${esc(s0.obs || "")}</textarea>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>`);
    bg.querySelector("#mod-cancel").onclick = fecharModal;
    bg.querySelector("#mod-ok").onclick = () => {
      s0.obs = bg.querySelector("#obs-txt").value.trim();
      salvar(); fecharModal(); renderRegistrar(); toast("Observação salva!");
    };
  }

  function selectMateriaTopico(pfx) {
    const opts = estado.materias.map((m) => `<option value="${m.id}">${m.nome}</option>`).join("");
    return `
      <label>Matéria</label>
      <select id="${pfx}-mat">${opts}</select>
      <label>Tópico</label>
      <select id="${pfx}-top"></select>`;
  }
  function ligarSelectMateriaTopico(pfx) {
    const selMat = el(`${pfx}-mat`), selTop = el(`${pfx}-top`);
    function popularTopicos() {
      const m = estado.materias.find((x) => x.id === selMat.value);
      selTop.innerHTML = (m ? m.topicos : [])
        .map((t) => `<option value="${t.id}">${t.status === "concluido" ? "✓ " : ""}${t.nome}</option>`)
        .join("");
    }
    selMat.addEventListener("change", popularTopicos);
    popularTopicos();
  }

  // Cronômetro baseado em horário (não em contagem), salvo no estado:
  // sobrevive a troca de tela, app em segundo plano e recarregar a página.
  let timerTick = null;
  function timerObj() {
    if (!estado.perfil.timer) estado.perfil.timer = { inicio: null, acum: 0 };
    return estado.perfil.timer;
  }
  function timerRodando() { return !!timerObj().inicio; }
  function timerSegs() {
    const t = timerObj();
    return Math.max(0, Math.floor(t.acum + (t.inicio ? (Date.now() - t.inicio) / 1000 : 0)));
  }
  function garantirTick() {
    if (timerRodando() && !timerTick) timerTick = setInterval(atualizaTimer, 1000);
    if (!timerRodando() && timerTick) { clearInterval(timerTick); timerTick = null; }
  }
  function atualizaTimer() {
    const s = timerSegs();
    const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    const txt = (h ? `${h}:${String(mm).padStart(2, "0")}` : String(mm).padStart(2, "0")) + ":" + String(ss).padStart(2, "0");
    const d = el("timer-disp"); if (d) d.textContent = txt;
    const ft = el("float-timer"); if (ft) ft.classList.toggle("rodando", timerRodando());
    const ftt = el("ft-txt"); if (ftt) ftt.textContent = (timerRodando() || s > 0) ? txt : "";
    const b = el("t-start"); if (b) b.textContent = timerRodando() ? "Pausar" : (s > 0 ? "Continuar" : "Iniciar");
    const sv = el("t-salvar"); if (sv) sv.style.display = s > 0 ? "block" : "none";
  }
  function iniciaTimer() {
    const t = timerObj();
    if (!t.inicio) { t.inicio = Date.now(); salvar(); }
    garantirTick(); atualizaTimer();
  }
  function pausaTimer() {
    const t = timerObj();
    if (t.inicio) { t.acum += (Date.now() - t.inicio) / 1000; t.inicio = null; salvar(); }
    garantirTick(); atualizaTimer();
  }
  function zerarTimer() {
    const t = timerObj();
    t.inicio = null; t.acum = 0; salvar();
    garantirTick(); atualizaTimer();
  }
  function toggleTimer() { if (timerRodando()) pausaTimer(); else iniciaTimer(); }
  function salvarSessaoTimer() {
    pausaTimer();
    const min = Math.round(timerSegs() / 60);
    if (min <= 0) { toast("Estude ao menos 1 minuto antes de salvar."); return; }
    registrarSessao(el("t-mat").value, el("t-top").value, min, 0, 0, false, el("t-obs").value);
    el("t-obs").value = "";
    zerarTimer();
    renderRegistrar();
    toast(`Sessão de ${min}min salva!`);
  }
  function salvarManual() {
    const min = +el("m-min").value || 0;
    const q = +el("m-q").value || 0;
    const a = +el("m-a").value || 0;
    if (min <= 0 && q <= 0) { toast("Informe minutos ou questões."); return; }
    registrarSessao(el("m-mat").value, el("m-top").value, min, q, a, el("m-concluir").checked, el("m-obs").value);
    renderRegistrar();
    toast("Lançamento salvo!");
  }
  function registrarSessao(matId, topId, min, q, a, concluir, obs) {
    const nota = (obs || "").trim();
    estado.sessoes.push(Object.assign({ id: S.uid("ses"), data: S.hojeISO(), materiaId: matId, topicoId: topId, minutos: min, questoes: q, acertos: a }, nota ? { obs: nota } : {}));
    const m = estado.materias.find((x) => x.id === matId);
    const t = m && m.topicos.find((x) => x.id === topId);
    if (t) {
      if (concluir && t.status !== "concluido") { t.status = "concluido"; t.estudadoEm = S.hojeISO(); agendarRevisoes(t.id, m.id); }
      else if (t.status === "novo") t.status = "estudando";
    }
    salvar();
  }

  /* ============================ TELA: QUESTÕES =========================== */
  // Dois bancos: Cesgranrio (múltipla escolha, provas reais) e Lei Seca
  // (certo/errado: texto original da lei = CERTO; pegadinha = ERRADO).
  let QBANCO = null, qCarregando = null, qSessao = null, qErro = false;
  const Q_POR_SESSAO = 10;
  function carregarQuestoes() {
    if (QBANCO) return Promise.resolve(QBANCO);
    if (!qCarregando) {
      qCarregando = Promise.all([
        fetch("questoes/cesgranrio.json?v=18").then((r) => r.json()),
        fetch("questoes/leiseca.json?v=18").then((r) => r.json()),
      ]).then(([c, l]) => {
        QBANCO = { cesg: c.questoes || [], lei: l.questoes || [] };
        qErro = false;
        return QBANCO;
      }).catch((e) => { qErro = true; qCarregando = null; throw e; });
    }
    return qCarregando;
  }
  function qCfg() {
    if (!estado.perfil.qCfg) estado.perfil.qCfg = { fonte: "cesg", materia: "todas" };
    return estado.perfil.qCfg;
  }
  function embaralhar(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function prepararItem(q) {
    if (q.a) { // Cesgranrio: a primeira alternativa é a correta
      return { tipo: "mc", id: q.id, m: q.m, p: q.p, e: q.e, alts: embaralhar(q.a.map((t, i) => ({ t, certa: i === 0 }))) };
    }
    const usarPegadinha = q.v && q.v.length && Math.random() < 0.55;
    const v = usarPegadinha ? q.v[Math.floor(Math.random() * q.v.length)] : null;
    return { tipo: "ce", id: q.id, m: q.m, l: q.l, r: q.r, o: q.o, afirm: v ? v.t : q.o, certo: !v, expl: v ? v.e : "", auto: !!(v && v.a) };
  }
  function iniciarSessaoQuestoes(soErradas) {
    return carregarQuestoes().then((B) => {
      const cfg = qCfg();
      let pool;
      if (soErradas) {
        const set = new Set(estado.qErradas);
        pool = [...B.cesg, ...B.lei].filter((q) => set.has(q.id));
      } else {
        pool = cfg.fonte === "lei" ? B.lei : B.cesg;
        if (cfg.materia !== "todas") pool = pool.filter((q) => q.m === cfg.materia);
      }
      if (!pool.length) { toast("Não há questões pra essa escolha."); qSessao = null; renderQuestoes(); return; }
      qSessao = { itens: embaralhar(pool).slice(0, Q_POR_SESSAO).map(prepararItem), i: 0, acertos: 0, resps: [], fim: false, revendo: false, erradas: !!soErradas };
      renderQuestoes();
    }).catch(() => { renderQuestoes(); });
  }
  function fmtEnun(txt) {
    let h = esc(txt);
    h = h.replace(/```[a-z]*\n?([\s\S]*?)```/gi, (_, c) => `<pre>${c.replace(/\n/g, "&#10;")}</pre>`);
    h = h.replace(/`([^`]+)`/g, '<span class="fonte-txt">$1</span>');
    h = h.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    return h.replace(/\n/g, "<br>");
  }
  function registrarResposta(item, ok) {
    estado.respostas.push({ id: S.uid("r"), d: S.hojeISO(), m: item.m, f: item.tipo === "mc" ? "cesg" : "lei", ok });
    const i = estado.qErradas.indexOf(item.id);
    if (!ok && i < 0) estado.qErradas.push(item.id);
    if (ok && i >= 0) estado.qErradas.splice(i, 1);
    salvar();
  }
  function respostaAtual(s) { return s.resps[s.i] == null ? null : s.resps[s.i]; }
  function nRespondidas(s) { return s.resps.filter((x) => x != null).length; }
  function responder(valor) {
    const s = qSessao;
    if (!s || respostaAtual(s) !== null) return; // resposta dada fica travada (não altera as estatísticas)
    const it = s.itens[s.i];
    const ok = it.tipo === "mc" ? !!it.alts[valor].certa : (valor === "certo") === it.certo;
    s.resps[s.i] = valor;
    if (ok) s.acertos++;
    registrarResposta(it, ok);
    renderQuestoes();
  }
  function proximaQuestao() {
    const s = qSessao;
    if (!s) return;
    if (s.i + 1 >= s.itens.length) { s.fim = true; s.revendo = false; }
    else s.i++;
    renderQuestoes();
  }
  function questaoAnterior() {
    const s = qSessao;
    if (!s || s.i === 0) return;
    s.i--;
    renderQuestoes();
  }

  function renderQuestoes() {
    const v = el("view-questoes");
    if (!QBANCO) {
      v.innerHTML = qErro
        ? `<div class="card"><div class="empty">Não consegui carregar as questões. Verifique a conexão e toque de novo na aba.</div></div>`
        : `<div class="card"><div class="empty">Abrindo o banco de questões…</div></div>`;
      if (!qErro) carregarQuestoes().then(renderQuestoes).catch(renderQuestoes);
      else { qErro = false; }
      return;
    }
    if (qSessao && qSessao.fim) return renderResultadoQ(v);
    if (qSessao) return renderQuestaoAtual(v);
    renderSetupQ(v);
  }

  function renderSetupQ(v) {
    const cfg = qCfg();
    const banco = cfg.fonte === "lei" ? QBANCO.lei : QBANCO.cesg;
    const cont = {};
    banco.forEach((q) => { cont[q.m] = (cont[q.m] || 0) + 1; });
    if (cfg.materia !== "todas" && !cont[cfg.materia]) cfg.materia = "todas";
    const chips = [`<button class="q-chip ${cfg.materia === "todas" ? "on" : ""}" data-m="todas">Todas <small>(${banco.length})</small></button>`]
      .concat(Object.keys(cont).sort().map((m) => `<button class="q-chip ${cfg.materia === m ? "on" : ""}" data-m="${esc(m)}">${esc(m)} <small>(${cont[m]})</small></button>`))
      .join("");
    v.innerHTML = `
      <div class="q-wrap">
        <div class="banner">✏️ Escolha o tipo de questão e a matéria. Suas respostas entram nos <strong>acertos</strong> do painel, e as erradas ficam guardadas pra você refazer.</div>
        <div class="sec-title">Tipo de questão ${hlp("questoes")}</div>
        <div class="q-fontes">
          <button class="q-fonte ${cfg.fonte === "cesg" ? "on" : ""}" data-f="cesg"><span class="t">Estilo da banca</span><span class="d">Múltipla escolha · provas reais da Cesgranrio (${QBANCO.cesg.length})</span></button>
          <button class="q-fonte ${cfg.fonte === "lei" ? "on" : ""}" data-f="lei"><span class="t">Lei seca</span><span class="d">Certo ou errado · CF, CTN, Lei 7.014 da BA, LC 87 e Simples (${QBANCO.lei.length} dispositivos)</span></button>
        </div>
        <div class="sec-title">Matéria</div>
        <div class="q-chips">${chips}</div>
        <button class="btn primary" id="q-start">Começar ${Q_POR_SESSAO} questões</button>
        ${estado.qErradas.length ? `<button class="btn" id="q-erradas" style="width:100%;margin-top:12px">Refazer as erradas (${estado.qErradas.length})</button>` : ""}
        <button class="btn" id="q-leis" style="width:100%;margin-top:12px">📖 Ler a lei (CF, CTN, Lei 7.014, LC 87 e LC 123)</button>
        <p class="q-credito">Questões da Cesgranrio: projeto QuestoesDeConcursoBot (GPL-3.0). Lei seca: app Lei Seca. Detalhes na aba Sobre.</p>
      </div>`;
    v.querySelectorAll(".q-fonte").forEach((b) => b.addEventListener("click", () => {
      cfg.fonte = b.dataset.f; cfg.materia = "todas"; salvar(); renderQuestoes();
    }));
    v.querySelectorAll(".q-chip").forEach((b) => b.addEventListener("click", () => {
      cfg.materia = b.dataset.m; salvar(); renderQuestoes();
    }));
    el("q-start").addEventListener("click", () => iniciarSessaoQuestoes(false));
    el("q-leis").addEventListener("click", escolherLei);
    const be = el("q-erradas");
    if (be) be.addEventListener("click", () => iniciarSessaoQuestoes(true));
  }

  function renderQuestaoAtual(v) {
    const s = qSessao, it = s.itens[s.i], resp = respostaAtual(s), respondida = resp !== null;
    const voltou = respondida && (s.revendo || s.i < nRespondidas(s) - 1);
    let corpo, fb = "";
    if (it.tipo === "mc") {
      const alts = it.alts.map((a, i) => {
        let cls = "";
        if (respondida && a.certa) cls = "certa";
        else if (respondida && i === resp) cls = "errada";
        return `<button class="q-alt ${cls}" data-i="${i}" ${respondida ? "disabled" : ""}><span class="letra">${"ABCDE"[i] || i + 1})</span><span>${esc(a.t)}</span></button>`;
      }).join("");
      corpo = `<div class="q-enun">${fmtEnun(it.e)}</div><div class="q-alts">${alts}</div>`;
      if (respondida) {
        const ok = !!it.alts[resp].certa;
        const iCerta = it.alts.findIndex((a) => a.certa);
        fb = `<div class="q-fb"><span class="tit">${ok ? "Acertou! ✨" : "Não foi dessa vez"}</span>${ok ? "" : `A resposta certa é a <strong>${"ABCDE"[iCerta]}</strong>.`}</div>`;
      }
    } else {
      const clsC = respondida ? (it.certo ? "certa" : (resp === "certo" ? "errada" : "")) : "";
      const clsE = respondida ? (!it.certo ? "certa" : (resp === "errado" ? "errada" : "")) : "";
      corpo = `
        <div class="q-lei-ref">${esc(it.r)} · julgue o texto abaixo:</div>
        <div class="q-afirm">${esc(it.afirm)}</div>
        <div class="q-ce">
          <button class="btn ${clsC}" data-ce="certo" ${respondida ? "disabled" : ""}>Certo</button>
          <button class="btn ${clsE}" data-ce="errado" ${respondida ? "disabled" : ""}>Errado</button>
        </div>`;
      if (respondida) {
        const ok = (resp === "certo") === it.certo;
        fb = it.certo
          ? `<div class="q-fb"><span class="tit">${ok ? "Acertou! ✨" : "Era CERTO"}</span>Esse é exatamente o texto da lei.</div>`
          : `<div class="q-fb"><span class="tit">${ok ? "Acertou, era pegadinha! ✨" : "Pegadinha! Era ERRADO"}</span>${esc(it.expl)}<span class="orig"><strong>Texto original:</strong> ${esc(it.o)}</span>${it.auto ? `<span class="auto-nota">Pegadinha gerada automaticamente a partir do texto oficial.</span>` : ""}</div>`;
        if (leiDoRotulo(it.l) && chaveDoRef(it.r)) {
          fb += `<button class="btn" id="q-lei" style="width:100%;margin-top:10px">📖 Ler o ${esc(it.r.split(",")[0])} inteiro</button>`;
        }
      }
    }
    const tag = it.tipo === "mc" ? `Cesgranrio · ${esc(it.p)}` : esc(it.l);
    v.innerHTML = `
      <div class="q-wrap">
        <div class="card">
          <div class="q-head"><span class="q-tag">${tag}</span><span>${s.revendo ? "revendo · " : s.erradas ? "refazendo erradas · " : ""}${s.i + 1} de ${s.itens.length}</span></div>
          ${voltou ? `<div class="q-revendo">↩ Você já respondeu esta. A resposta fica registrada como foi dada.</div>` : ""}
          <div style="font-family:var(--f-hand);font-size:16px;color:var(--text-2);margin-bottom:8px">${esc(it.m)}</div>
          ${corpo}
          ${fb}
          <div class="q-foot">
            <span class="placar">acertos: ${s.acertos} de ${nRespondidas(s)}</span>
            <span style="display:flex;gap:10px;flex-wrap:wrap">
              ${s.i > 0 ? `<button class="btn" id="q-ant">← Anterior</button>` : ""}
              <button class="btn" id="q-sair">${s.revendo ? "Voltar ao resultado" : "Encerrar"}</button>
              ${respondida ? `<button class="btn primary" id="q-prox" style="width:auto">${s.i + 1 >= s.itens.length ? "Ver resultado" : "Próxima →"}</button>` : ""}
            </span>
          </div>
        </div>
      </div>`;
    v.querySelectorAll(".q-alt").forEach((b) => b.addEventListener("click", () => responder(+b.dataset.i)));
    v.querySelectorAll("[data-ce]").forEach((b) => b.addEventListener("click", () => responder(b.dataset.ce)));
    const bp = el("q-prox"); if (bp) bp.addEventListener("click", proximaQuestao);
    const ba = el("q-ant"); if (ba) ba.addEventListener("click", questaoAnterior);
    const bl = el("q-lei"); if (bl) bl.addEventListener("click", () => abrirLei(leiDoRotulo(it.l), chaveDoRef(it.r), it.r));
    el("q-sair").addEventListener("click", () => {
      if (s.revendo) { s.fim = true; s.revendo = false; renderQuestoes(); return; }
      const n = nRespondidas(s);
      if (!n) { qSessao = null; renderQuestoes(); return; }
      s.fim = true;
      s.itens = s.itens.slice(0, n); // só as que ela respondeu
      s.resps = s.resps.slice(0, n);
      renderQuestoes();
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderResultadoQ(v) {
    const s = qSessao, n = s.itens.length || 1;
    const pct = Math.round((s.acertos / n) * 100);
    const msg = pct >= 80 ? "Mandou muito bem!" : pct >= 60 ? "Bom caminho!" : "Bora revisar!";
    v.innerHTML = `
      <div class="q-wrap">
        <div class="card">
          <div class="q-res">
            <div class="msg">${msg}</div>
            <div class="nota">${s.acertos}/${s.itens.length}</div>
            <div class="meta-lbl">${pct}% de acertos nesta sessão</div>
          </div>
          <button class="btn" id="q-rever" style="width:100%;margin-bottom:10px">↩ Rever as questões desta sessão</button>
          <div class="btn-row">
            <button class="btn" id="q-novo" style="flex:1">Nova sessão</button>
            ${estado.qErradas.length ? `<button class="btn primary" id="q-refazer" style="flex:1">Refazer erradas (${estado.qErradas.length})</button>` : ""}
          </div>
        </div>
      </div>`;
    el("q-novo").addEventListener("click", () => { qSessao = null; renderQuestoes(); });
    el("q-rever").addEventListener("click", () => { s.fim = false; s.revendo = true; s.i = 0; renderQuestoes(); });
    const br = el("q-refazer"); if (br) br.addEventListener("click", () => iniciarSessaoQuestoes(true));
  }

  /* ============================ LER A LEI ================================= */
  const LEIS = [
    { id: "cf", nome: "Constituição Federal" },
    { id: "ctn", nome: "Código Tributário Nacional" },
    { id: "lei7014", nome: "Lei 7.014/96 — ICMS da Bahia" },
    { id: "lc87", nome: "LC 87/96 — Lei Kandir (ICMS)" },
    { id: "lc123", nome: "LC 123/06 — Simples Nacional" },
  ];
  const LEI_CACHE = {};
  function carregarLei(id) {
    if (LEI_CACHE[id]) return Promise.resolve(LEI_CACHE[id]);
    return fetch(`leis/${id}.json?v=18`).then((r) => r.json()).then((j) => (LEI_CACHE[id] = j));
  }
  function leiDoRotulo(l) {
    if (!l) return null;
    if (l.startsWith("CF")) return "cf";
    if (l === "CTN") return "ctn";
    if (l.includes("7.014")) return "lei7014";
    if (l.includes("LC 87")) return "lc87";
    if (l.includes("LC 123")) return "lc123";
    return null;
  }
  function chaveDoRef(ref) {
    const m = /Art\.\s*(\d+)[º°]?(?:-([A-Z]))?/.exec(ref || "");
    return m ? m[1] + (m[2] ? "-" + m[2] : "") : null;
  }
  // rótulo do trecho pra destacar (ex.: "Art. 5º, XXIV" -> "XXIV -"; "§ 1º"; "a)")
  function marcadorDoRef(ref) {
    const partes = (ref || "").split(",").map((s) => s.trim());
    if (partes.length < 2) return null;
    const p = partes[partes.length - 1];
    if (/^[IVXLC]+(-[A-Z])?$/.test(p)) return new RegExp("^" + p.replace("-", "\\-") + "\\s*[-–]");
    if (p.startsWith("§")) return new RegExp("^" + p.replace(/\s+/g, "\\s*").replace("º", "[º°]?") + "\\b");
    if (p.startsWith("Parágrafo")) return /^Parágrafo único/;
    if (/^[a-z]$/.test(p)) return new RegExp("^" + p + "\\)");
    return null;
  }
  function abrirLei(id, chave, ref) {
    abrirModal(`<div class="lei-box"><div class="empty">Abrindo a lei…</div></div>`).querySelector(".modal").classList.add("modal-lei");
    carregarLei(id).then((L) => {
      let idx = Math.max(0, L.artigos.findIndex((a) => a.k === chave));
      const marca = marcadorDoRef(ref);
      const desenhar = (destacar) => {
        const a = L.artigos[idx];
        const linhas = a.t.split("\n").map((ln) => {
          const hl = destacar && marca && marca.test(ln) ? " hl" : "";
          const recuo = /^([IVXLC]+(-[A-Z])?\s*[-–]|[a-z]\)|\d+\.)/.test(ln) ? " rec" : "";
          return `<p class="lei-ln${hl}${recuo}">${esc(ln)}</p>`;
        }).join("");
        const box = document.querySelector("#modal-bg .lei-box");
        if (!box) return;
        box.innerHTML = `
          <h3>📖 ${esc(L.nome)}</h3>
          <div class="lei-busca"><input type="search" id="lei-q" placeholder="nº do artigo ou palavra (ex.: 155, alíquota)" /><button class="btn" id="lei-ir">Buscar</button></div>
          <div id="lei-res"></div>
          <div class="lei-art">
            <div class="lei-cab"><strong>${esc(a.a)}</strong>${a.loc ? `<small>${esc(a.loc)}</small>` : ""}</div>
            ${linhas}
          </div>
          <div class="btn-row">
            <button class="btn" id="lei-ant" ${idx === 0 ? "disabled" : ""} style="flex:1">‹ anterior</button>
            <button class="btn" id="lei-fechar" style="flex:1">Fechar</button>
            <button class="btn" id="lei-prox" ${idx >= L.artigos.length - 1 ? "disabled" : ""} style="flex:1">próximo ›</button>
          </div>
          <p class="lei-fonte">${esc(L.fonte)}${L.credito ? ` · ${esc(L.credito)}` : ""}${id === "lei7014" ? " · dispositivos revogados não aparecem" : ""}</p>`;
        box.querySelector("#lei-ant").onclick = () => { idx--; desenhar(false); };
        box.querySelector("#lei-prox").onclick = () => { idx++; desenhar(false); };
        box.querySelector("#lei-fechar").onclick = fecharModal;
        const buscar = () => {
          const q = box.querySelector("#lei-q").value.trim();
          if (!q) return;
          const num = /^\d+(-[a-z])?$/i.test(q) ? q.toUpperCase() : null;
          if (num) {
            const i = L.artigos.findIndex((x) => x.k === num);
            if (i >= 0) { idx = i; desenhar(false); } else toast("Artigo não encontrado nesta lei.");
            return;
          }
          const termo = q.toLowerCase();
          const achados = L.artigos.map((x, i) => ({ x, i })).filter(({ x }) => x.t.toLowerCase().includes(termo)).slice(0, 15);
          box.querySelector("#lei-res").innerHTML = achados.length
            ? `<div class="lei-achados">${achados.map(({ x, i }) => `<button class="q-chip" data-i="${i}">${esc(x.a)}</button>`).join("")}</div>`
            : `<p class="dica">Nada encontrado com "${esc(q)}".</p>`;
          box.querySelectorAll(".lei-achados [data-i]").forEach((b) => (b.onclick = () => { idx = +b.dataset.i; desenhar(false); }));
        };
        box.querySelector("#lei-ir").onclick = buscar;
        box.querySelector("#lei-q").addEventListener("keydown", (e) => { if (e.key === "Enter") buscar(); });
        const alvo = box.querySelector(".lei-ln.hl");
        if (alvo) alvo.scrollIntoView({ block: "center" });
        else box.closest(".modal").scrollTop = 0;
      };
      desenhar(true);
    }).catch(() => {
      const box = document.querySelector("#modal-bg .lei-box");
      if (box) box.innerHTML = `<div class="empty">Não consegui abrir a lei agora.</div><button class="btn" onclick="document.getElementById('modal-bg').remove()" style="width:100%">Fechar</button>`;
    });
  }
  function escolherLei() {
    const bg = abrirModal(`<h3>📖 Ler a lei</h3><p class="sub">Texto oficial, artigo por artigo. Funciona sem internet.</p>
      <div class="pick">${LEIS.map((l) => `<button data-lei="${l.id}">${esc(l.nome)}</button>`).join("")}</div>`);
    bg.querySelectorAll("[data-lei]").forEach((b) => b.addEventListener("click", () => abrirLei(b.dataset.lei, null, null)));
  }

  /* ============================ TELA: REVISÕES =========================== */
  let ultimoToqueRev = 0;
  const revEscolha = {};
  function renderRevisoes() {
    const hoje = S.hojeISO();
    const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    function labelData(iso) {
      if (iso <= hoje) return "Hoje";
      if (iso === S.addDiasISO(hoje, 1)) return "Amanhã";
      const dow = DOW[new Date(iso + "T00:00:00").getDay()];
      return `${dow} ${iso.slice(8)}/${iso.slice(5, 7)}`;
    }
    const NOMES = ["Errei", "Difícil", "Bom", "Fácil"];
    const fmtD = (n) => (n === 1 ? "1 dia" : `${n} dias`);
    function linhaFeita(r) {
      const n = nomeTopico(r.topicoId);
      const f = revFeitas[r.topicoId];
      const dias = Math.max(1, Math.round((new Date(estado.cards[r.topicoId].c.due) - new Date()) / 864e5));
      return `<div class="rev-item feito" data-t="${r.topicoId}">
        <div class="txt"><span class="mat">${esc(n.mat)}</span>${esc(n.top)}</div>
        <div class="rev-ok"><span class="rn-sel rn${f.nota}">✓ ${NOMES[f.nota - 1]}</span><span>volta em ${fmtD(dias)}</span>
          <button class="link-btn rev-desfazer" data-desfazer="${r.topicoId}">desfazer</button></div>
      </div>`;
    }
    function linhaHoje(r) {
      if (revFeitas[r.topicoId]) return linhaFeita(r);
      const n = nomeTopico(r.topicoId);
      const pv = previaRevisao(r.topicoId) || [1, 1, 1, 1];
      const esc_ = revEscolha[r.topicoId];
      return `<div class="rev-item${esc_ ? " escolhendo" : ""}" data-t="${r.topicoId}">
        <div class="txt"><span class="mat">${esc(n.mat)}</span>${esc(n.top)} <span class="revtag">${r.n + 1}ª revisão</span></div>
        <div class="rev-notas">${NOMES.map((nm, i) => `<button class="rn rn${i + 1}${esc_ === i + 1 ? " sel" : esc_ ? " apagado" : ""}" data-nota="${i + 1}">${nm}<small>volta em ${fmtD(pv[i])}</small></button>`).join("")}</div>
        ${esc_ ? `<div class="rev-conf">
          <button class="btn" data-cancelar="${r.topicoId}">Cancelar</button>
          <button class="btn primary" data-confirmar="${r.topicoId}">Confirmar: ${NOMES[esc_ - 1]} · volta em ${fmtD(pv[esc_ - 1])}</button>
        </div>` : ""}
      </div>`;
    }
    function linhaProx(r) {
      const n = nomeTopico(r.topicoId);
      return `<div class="task"><span class="box dash"></span>
        <div class="txt"><span class="mat">${esc(n.mat)}</span>${esc(n.top)}</div>
        <span class="revtag">${r.n + 1}ª revisão</span></div>`;
    }

    Object.keys(revFeitas).forEach((t) => { if (revFeitas[t].dia !== hoje || !estado.cards[t]) delete revFeitas[t]; });
    const todos = cartoes().sort((a, b) => a.data.localeCompare(b.data));
    // as avaliadas agora continuam na lista de hoje, na mesma posição
    const posHoje = (r) => (revFeitas[r.topicoId] ? revFeitas[r.topicoId].dataAntes : r.data);
    const dueHoje = todos.filter((r) => r.data <= hoje || revFeitas[r.topicoId])
      .sort((a, b) => posHoje(a).localeCompare(posHoje(b)) || a.topicoId.localeCompare(b.topicoId));
    const pendHoje = dueHoje.filter((r) => !revFeitas[r.topicoId]).length;
    const prox = todos.filter((r) => r.data > hoje && !revFeitas[r.topicoId]);
    const grupos = [];
    prox.forEach((r) => {
      let g = grupos.find((x) => x.data === r.data);
      if (!g) { g = { data: r.data, itens: [] }; grupos.push(g); }
      g.itens.push(r);
    });
    const gruposHTML = grupos.slice(0, 12).map((g) => `
      <div class="rev-group">
        <div class="rev-group-head"><span>${labelData(g.data)}</span><span class="rev-count">${g.itens.length}</span></div>
        ${g.itens.map(linhaProx).join("")}
      </div>`).join("");

    el("view-revisoes").innerHTML = `
      <div class="card">
        <h3>Para revisar hoje <span style="font-family:var(--f-hand);font-size:17px;color:var(--text-2)">(${pendHoje})</span> ${hlp("revisoes")}</h3>
        ${dueHoje.length ? `<p class="dica">Revise o assunto e toque em como foi. Escolha como foi e toque em Confirmar; o app calcula sozinho quando ele volta. Confirmou errado? Use "desfazer".</p>${dueHoje.map(linhaHoje).join("")}` : '<div class="empty">Nada pendente por enquanto. ✨</div>'}
      </div>
      <div class="card">
        <h3>Agenda de revisões</h3>
        <p class="dica">As datas se ajustam à sua memória: o que você lembra fácil volta mais tarde, o que você erra volta logo${diasAteProximaProva() ? ", e nada fica marcado depois da próxima prova" : ""}.</p>
        ${grupos.length ? gruposHTML : '<div class="empty">Conforme você conclui tópicos, as revisões aparecem aqui.</div>'}
      </div>
    `;
    // 1º toque escolhe a nota; só o "Confirmar" grava
    el("view-revisoes").querySelectorAll(".rev-item [data-nota]").forEach((b) =>
      b.addEventListener("click", () => {
        const t = b.closest(".rev-item").dataset.t;
        Object.keys(revEscolha).forEach((k) => { if (k !== t) delete revEscolha[k]; }); // uma escolha aberta por vez
        revEscolha[t] = +b.dataset.nota;
        ultimoToqueRev = Date.now();
        renderRevisoes();
      })
    );
    el("view-revisoes").querySelectorAll("[data-cancelar]").forEach((b) =>
      b.addEventListener("click", () => { delete revEscolha[b.dataset.cancelar]; renderRevisoes(); }));
    el("view-revisoes").querySelectorAll("[data-confirmar]").forEach((b) =>
      b.addEventListener("click", () => {
        if (Date.now() - ultimoToqueRev < 500) return; // toque duplo não confirma sem querer
        const t = b.dataset.confirmar;
        const nota = revEscolha[t];
        delete revEscolha[t];
        if (nota) revisar(t, nota);
        ultimoToqueRev = Date.now();
        renderRevisoes();
      })
    );
    el("view-revisoes").querySelectorAll("[data-desfazer]").forEach((b) =>
      b.addEventListener("click", () => {
        desfazerRevisao(b.dataset.desfazer);
        ultimoToqueRev = Date.now();
        toast("Desfeito. Avalie de novo.");
        renderRevisoes();
      })
    );
  }

  /* ============================ TELA: SIMULADOS ========================== */
  const pctSim = (s) => (s.total ? Math.round((s.acertos / s.total) * 100) : 0);
  function graficoSimulados(lista) {
    if (lista.length < 2) return `<div class="empty" style="font-size:16px">Registre pelo menos 2 simulados pra ver sua evolução.</div>`;
    const W = 600, H = 220, px = 34, py = 18;
    const x = (i) => px + (i * (W - 2 * px)) / (lista.length - 1);
    const y = (p) => py + ((100 - p) * (H - 2 * py)) / 100;
    const pts = lista.map((s, i) => `${x(i).toFixed(1)},${y(pctSim(s)).toFixed(1)}`).join(" ");
    const guias = [25, 50, 75].map((p) => `<line x1="${px}" x2="${W - px}" y1="${y(p)}" y2="${y(p)}" class="g-guia"/><text x="4" y="${y(p) + 4}" class="g-txt">${p}%</text>`).join("");
    const meta = estado.concurso.notaCorte ? `<line x1="${px}" x2="${W - px}" y1="${y(estado.concurso.notaCorte)}" y2="${y(estado.concurso.notaCorte)}" class="g-corte"/><text x="${px + 6}" y="${y(estado.concurso.notaCorte) - 6}" class="g-txt">nota de corte (${estado.concurso.notaCorte}%)</text>` : "";
    const pontos = lista.map((s, i) => `<circle cx="${x(i)}" cy="${y(pctSim(s))}" r="7" class="g-pt"/><text x="${x(i)}" y="${y(pctSim(s)) - 12}" text-anchor="middle" class="g-val">${pctSim(s)}%</text><text x="${x(i)}" y="${H - 2}" text-anchor="middle" class="g-txt">${s.data.slice(8)}/${s.data.slice(5, 7)}</text>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img" aria-label="Evolução dos simulados">${guias}${meta}<polyline points="${pts}" class="g-linha"/>${pontos}</svg>`;
  }
  function renderSimulados() {
    const lista = [...estado.simulados].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
    const ult = lista[lista.length - 1], ant = lista[lista.length - 2];
    const melhor = lista.reduce((m, s) => (!m || pctSim(s) > pctSim(m) ? s : m), null);
    const media = lista.length ? Math.round(lista.reduce((a, s) => a + pctSim(s), 0) / lista.length) : null;
    const delta = ult && ant ? pctSim(ult) - pctSim(ant) : null;
    const deltaTxt = delta == null ? "" : `<small>${delta > 0 ? "▲ +" : delta < 0 ? "▼ " : "= "}${delta} pts</small>`;
    const cards = [...lista].reverse().map((s) => {
      const ritmo = s.minutos && s.total ? ` · ${(s.minutos / s.total).toFixed(1).replace(".", ",")} min/questão` : "";
      return `<div class="sim-item">
        <div class="txt"><strong>${esc(s.nome)}</strong><span class="meta">${s.data.slice(8)}/${s.data.slice(5, 7)}/${s.data.slice(0, 4)} · ${s.acertos}/${s.total} acertos${s.minutos ? ` · ${fmtMin(s.minutos)}` : ""}${ritmo}</span>${s.obs ? `<span class="meta">“${esc(s.obs)}”</span>` : ""}</div>
        <span class="sim-pct">${pctSim(s)}%</span>
        <button class="sim-del" data-id="${s.id}" aria-label="Apagar simulado">✕</button>
      </div>`;
    }).join("");
    el("view-simulados").innerHTML = `
      <div class="banner">📝 Fez um simulado (de cursinho, de prova antiga, do app)? Registre aqui o resultado pra acompanhar sua evolução até a prova.</div>
      <div class="tiles">
        <div class="tile"><div class="lbl">último</div><div class="val">${ult ? pctSim(ult) + "<small>%</small>" : "—"} ${deltaTxt}</div></div>
        <div class="tile"><div class="lbl">melhor</div><div class="val">${melhor ? pctSim(melhor) + "<small>%</small>" : "—"}</div></div>
        <div class="tile"><div class="lbl">média</div><div class="val">${media == null ? "—" : media + "<small>%</small>"}</div></div>
        <div class="tile"><div class="lbl">simulados</div><div class="val">${lista.length}</div></div>
      </div>
      <button class="btn primary" id="sim-novo" style="margin-bottom:16px">+ Registrar simulado</button>
      <div class="card"><h3>Evolução ${hlp("simulados")}</h3>${graficoSimulados(lista)}</div>
      <div class="card"><h3>Seus simulados</h3>${cards || '<div class="empty" style="font-size:16px">Nenhum simulado ainda.</div>'}</div>`;
    el("sim-novo").addEventListener("click", modalSimulado);
    el("view-simulados").querySelectorAll(".sim-del").forEach((b) => b.addEventListener("click", () => {
      const s = estado.simulados.find((x) => x.id === b.dataset.id);
      if (!s) return;
      const bg = abrirModal(`<h3>Apagar simulado?</h3><p class="sub">"${esc(s.nome)}" (${pctSim(s)}%) vai sumir da lista e do gráfico. Não dá pra desfazer.</p>
        <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn" id="mod-ok" style="flex:1;background:var(--red)">Apagar</button></div>`);
      bg.querySelector("#mod-cancel").onclick = fecharModal;
      bg.querySelector("#mod-ok").onclick = () => { estado.simulados = estado.simulados.filter((x) => x.id !== s.id); salvar(); fecharModal(); renderSimulados(); };
    }));
  }
  function modalSimulado() {
    const bg = abrirModal(`
      <h3>Registrar simulado</h3>
      <label>Nome</label><input type="text" id="s-nome" placeholder="Simulado SEFAZ-BA nº 1" />
      <label>Data</label><input type="date" id="s-data" value="${S.hojeISO()}" />
      <div style="display:flex;gap:10px">
        <div style="flex:1"><label>Questões</label><input type="number" id="s-total" min="1" placeholder="70" /></div>
        <div style="flex:1"><label>Acertos</label><input type="number" id="s-acertos" min="0" placeholder="0" /></div>
      </div>
      <label>Tempo gasto, em minutos (opcional)</label><input type="number" id="s-min" min="0" placeholder="240" />
      <label>Observação (opcional)</label><input type="text" id="s-obs" placeholder="ex.: errei muito em Contabilidade" />
      <p class="erro-form" id="s-erro"></p>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>`);
    const v = (id) => bg.querySelector(id).value.trim();
    bg.querySelectorAll("input").forEach((i) => i.addEventListener("input", () => (bg.querySelector("#s-erro").textContent = "")));
    bg.querySelector("#mod-cancel").onclick = fecharModal;
    bg.querySelector("#mod-ok").onclick = () => {
      const total = +v("#s-total"), acertos = +v("#s-acertos"), minutos = +v("#s-min") || 0;
      let erro = "";
      if (!v("#s-nome")) erro = "Dê um nome ao simulado.";
      else if (!v("#s-data")) erro = "Escolha a data.";
      else if (!(total > 0)) erro = "Informe quantas questões tinha.";
      else if (!(acertos >= 0) || acertos > total) erro = "Os acertos precisam estar entre 0 e o total de questões.";
      if (erro) { bg.querySelector("#s-erro").textContent = erro; return; }
      estado.simulados.push({ id: S.uid("sim"), data: v("#s-data"), nome: v("#s-nome"), total, acertos, minutos, obs: v("#s-obs") });
      salvar(); fecharModal(); renderSimulados();
      toast("Simulado registrado!");
    };
    bg.querySelector("#s-nome").focus();
  }

  /* ============================ TELA: HISTÓRICO ========================== */
  let histMes = null; // ISO do 1º dia do mês exibido
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  function intensidade(min) {
    if (min <= 0) return 0;
    if (min <= 30) return 1;
    if (min <= 60) return 2;
    if (min <= 120) return 3;
    return 4;
  }
  function melhorSequencia() {
    const dias = [...new Set(estado.sessoes.filter((s) => (s.minutos || 0) > 0).map((s) => s.data))].sort();
    let best = 0, cur = 0, prev = null;
    for (const d of dias) {
      cur = (prev && S.addDiasISO(prev, 1) === d) ? cur + 1 : 1;
      best = Math.max(best, cur); prev = d;
    }
    return best;
  }
  function isoMesDelta(iso, delta) {
    let y = parseInt(iso.slice(0, 4)), m = parseInt(iso.slice(5, 7)) + delta;
    while (m < 1) { m += 12; y--; }
    while (m > 12) { m -= 12; y++; }
    return `${y}-${String(m).padStart(2, "0")}-01`;
  }
  function verDia(iso) {
    const ss = estado.sessoes.filter((s) => s.data === iso);
    const titulo = `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    if (!ss.length) { modalInfo(titulo, "Nenhum estudo registrado neste dia."); return; }
    const total = ss.reduce((a, s) => a + (s.minutos || 0), 0);
    const linhas = ss.map((s) => {
      const n = nomeTopico(s.topicoId);
      const q = s.questoes ? ` · ${s.acertos || 0}/${s.questoes}` : "";
      return `<div class="task"><div class="txt"><span class="mat">${esc(n.mat)}</span>${esc(n.top)}${s.obs ? `<span class="dia-obs">📝 ${esc(s.obs)}</span>` : ""}</div><span class="meta">${fmtMin(s.minutos || 0)}${q}</span></div>`;
    }).join("");
    const bg = abrirModal(`<h3>${titulo}</h3><p class="sub">${fmtMin(total)} estudados</p>${linhas}<button class="btn primary" id="info-ok" style="width:100%;margin-top:10px">Fechar</button>`);
    bg.querySelector("#info-ok").addEventListener("click", fecharModal);
  }
  function estatisticasHTML() {
    // horas por matéria
    const porMat = {};
    estado.sessoes.forEach((s) => {
      const n = nomeMateriaPorId(s.materiaId);
      if (n && s.minutos) porMat[n] = (porMat[n] || 0) + s.minutos;
    });
    const mats = Object.entries(porMat).sort((a, b) => b[1] - a[1]);
    const maxM = Math.max(1, ...mats.map((m) => m[1]));
    const horasMat = mats.length
      ? mats.map(([n, min]) => `<div class="row-prog"><span class="nome">${esc(n)}</span><span class="bar"><span style="width:${Math.round((min / maxM) * 100)}%"></span></span><span class="pct" style="width:56px">${fmtMin(min)}</span></div>`).join("")
      : `<div class="empty" style="font-size:16px">Use o cronômetro ou o lançamento manual pra ver aqui.</div>`;
    // últimas 8 semanas (segunda a domingo)
    const semanas = [];
    let ini = inicioSemana(S.hojeISO());
    for (let w = 7; w >= 0; w--) {
      const s0 = S.addDiasISO(ini, -7 * w);
      let tot = 0;
      for (let i = 0; i < 7; i++) tot += minutosDoDia(S.addDiasISO(s0, i));
      semanas.push({ s0, tot });
    }
    const maxS = Math.max(1, ...semanas.map((s) => s.tot));
    const semHTML = semanas.map((s, i) => `
      <div class="col${i === semanas.length - 1 ? " hoje" : ""}" title="${fmtMin(s.tot)}">
        <div class="bar-v" style="height:${Math.max(4, Math.round((s.tot / maxS) * 100))}%"></div>
        <span>${s.s0.slice(8)}/${s.s0.slice(5, 7)}</span>
      </div>`).join("");
    // questões
    const cesgR = estado.respostas.filter((r) => r.f === "cesg"), leiR = estado.respostas.filter((r) => r.f === "lei");
    const pc = (arr) => (arr.length ? Math.round((arr.filter((r) => r.ok).length / arr.length) * 100) + "%" : "—");
    const totTop = estado.materias.reduce((a, m) => a + m.topicos.length, 0);
    const feitos = estado.materias.reduce((a, m) => a + m.topicos.filter((t) => t.status === "concluido").length, 0);
    return `
      <h2 class="sec-title" style="margin-top:6px">Estatísticas</h2>
      <div class="grid-2">
        <div class="col">
          <div class="card"><h3>Horas por matéria</h3>${horasMat}</div>
        </div>
        <div class="col">
          <div class="card"><h3>Últimas 8 semanas</h3><div class="week">${semHTML}</div></div>
          <div class="card"><h3>Questões e revisões</h3>
            <div class="ac-row"><span>Estilo da banca (Cesgranrio)</span><span><span class="n">${cesgR.length} respondidas</span> <span class="pct">${pc(cesgR)}</span></span></div>
            <div class="ac-row"><span>Lei seca (certo/errado)</span><span><span class="n">${leiR.length} respondidas</span> <span class="pct">${pc(leiR)}</span></span></div>
            <div class="ac-row"><span>Questões erradas pra refazer</span><span class="pct">${estado.qErradas.length}</span></div>
            <div class="ac-row"><span>Revisões feitas</span><span class="pct">${estado.revLog.length}</span></div>
            <div class="ac-row"><span>Tópicos concluídos</span><span><span class="n">de ${totTop}</span> <span class="pct">${feitos}</span></span></div>
          </div>
        </div>
      </div>`;
  }
  function renderHistorico() {
    if (!histMes) histMes = S.hojeISO().slice(0, 8) + "01";
    const y = parseInt(histMes.slice(0, 4)), mo = parseInt(histMes.slice(5, 7));
    const offset = new Date(y, mo - 1, 1).getDay();
    const diasNoMes = new Date(y, mo, 0).getDate();

    let cells = "";
    for (let i = 0; i < offset; i++) cells += `<div class="cal-cell empty"></div>`;
    for (let d = 1; d <= diasNoMes; d++) {
      const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const min = minutosDoDia(iso);
      const hoje = iso === S.hojeISO() ? " today" : "";
      cells += `<div class="cal-cell d${intensidade(min)}${hoje}" data-dia="${iso}"><span>${d}</span></div>`;
    }

    const totalMin = estado.sessoes.reduce((a, s) => a + (s.minutos || 0), 0);
    const diasEstudados = new Set(estado.sessoes.filter((s) => (s.minutos || 0) > 0).map((s) => s.data)).size;
    const acG = acertosGeral();
    const pctAc = acG.pct == null ? 0 : acG.pct;

    el("view-historico").innerHTML = `
      <div class="tiles" style="grid-template-columns:repeat(4,1fr)">
        <div class="tile"><div class="lbl">Total</div><div class="val">${fmtMin(totalMin)}</div></div>
        <div class="tile"><div class="lbl">Dias</div><div class="val">${diasEstudados}</div></div>
        <div class="tile"><div class="lbl">Melhor seq.</div><div class="val">🔥 ${melhorSequencia()}</div></div>
        <div class="tile"><div class="lbl">Acertos</div><div class="val">${pctAc}<small>%</small></div></div>
      </div>
      <div class="card">
        <div class="cal-head">
          <button class="cal-nav" id="cal-prev" aria-label="Mês anterior">‹</button>
          <strong>${MESES[mo - 1]} ${y}</strong>
          <button class="cal-nav" id="cal-next" aria-label="Próximo mês">›</button>
        </div>
        <div class="cal-dow">${["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span>${x}</span>`).join("")}</div>
        <div class="cal-grid">${cells}</div>
        <div class="cal-legend"><span>menos</span><i class="d1"></i><i class="d2"></i><i class="d3"></i><i class="d4"></i><span>mais</span></div>
        <p style="font-size:12px;color:var(--text-3);margin-top:10px">Toque num dia para ver o que você estudou.</p>
      </div>
      ${estatisticasHTML()}
    `;
    el("cal-prev").addEventListener("click", () => { histMes = isoMesDelta(histMes, -1); renderHistorico(); });
    el("cal-next").addEventListener("click", () => { histMes = isoMesDelta(histMes, 1); renderHistorico(); });
    el("view-historico").querySelectorAll(".cal-cell[data-dia]").forEach((c) =>
      c.addEventListener("click", () => verDia(c.dataset.dia))
    );
  }

  /* ============================ TELA: SOBRE =============================== */
  function renderSobre() {
    const gerais = [
      ["Língua Portuguesa", 7], ["Direito Constitucional", 5], ["Direito Administrativo", 5],
      ["Direito Tributário", 5], ["Contabilidade Geral", 5], ["Estatística", 5], ["Noções de Igualdade Racial", 3],
    ];
    const linhasGerais = gerais.map(([n, q]) => `<tr><td>${n}</td><td>${q} questões</td></tr>`).join("");
    el("view-sobre").innerHTML = `
      <img class="capa-sobre" src="img/capa.jpg" alt="Capa do caderno Rumo à SEFAZ" />
      <div class="card" id="card-nuvem"></div>
      <div class="card">
        <h3>Seus dados ${hlp("backup")}</h3>
        <p class="dica">${window.NUVEM && window.NUVEM.ativo()
          ? "Tudo fica salvo neste aparelho e também na sua nuvem (card acima). O backup .json é uma garantia extra: guarde um de vez em quando."
          : "Tudo o que você registra fica salvo <strong>só neste aparelho</strong>. As atualizações do app não apagam nada; o que apaga é limpar os dados do navegador, desinstalar o app ou trocar de aparelho. Por isso, faça um backup de vez em quando "}</p>
        <p class="dica" id="dados-status">Último backup: ${estado.perfil.ultimoBackup ? estado.perfil.ultimoBackup.split("-").reverse().join("/") : "nenhum ainda"}</p>
        <div class="btn-row">
          <button class="btn primary" id="bk-baixar" style="flex:1">⬇ Baixar backup</button>
          <button class="btn" id="bk-restaurar" style="flex:1">⬆ Restaurar backup</button>
        </div>
        <input type="file" id="bk-arquivo" accept="application/json,.json" style="display:none" />
      </div>
      <div class="card">
        <h3>Receita Federal (Analista-Tributário)</h3>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">Banca <strong>FGV</strong>, prova prevista para <strong>21/03/2027</strong>. Manhã: 60 questões básicas (1 ponto cada) e a discursiva; tarde: 80 específicas (2 pontos cada). Para passar: 50% nas básicas, 50% nas específicas e <strong>nenhuma matéria zerada</strong>; discursiva com mínimo de 15 de 30.</p>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">A ordem dos tópicos segue o que mais caiu nas provas reais da FGV de 2023 (Analista manhã e tarde e Auditor tarde), classificadas questão por questão, conferida com levantamentos do TEC Concursos e do Estratégia. Assuntos novos (CBS, Imposto Seletivo, OEA, LC 225/2026) aparecem como "sem histórico". É uma prova por cargo: serve de tendência, não de garantia.</p>
      </div>
      <div class="card">
        <h3>Em que este app se baseia</h3>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">A lista de matérias e a prioridade de cada uma vêm da <strong>última prova já realizada</strong> para o cargo: concurso <strong>SEFAZ-BA — Agente de Tributos Estaduais</strong>, aplicado pela banca <strong>FGV em 2022</strong> (70 questões objetivas). Os pesos do cronograma seguem quantas questões cada matéria teve nessa prova — não são chutes.</p>
      </div>
      <div class="card">
        <h3>Distribuição da prova — FGV 2022</h3>
        <p style="font-size:13px;color:var(--text-3);margin:0 0 8px">Conhecimentos gerais (35 de 70 questões):</p>
        <table class="sobre-tbl">${linhasGerais}</table>
        <p style="font-size:13px;color:var(--text-2);margin:12px 0 0;line-height:1.6">As <strong>específicas da área de Administração Tributária</strong> (35 questões) são: <strong>Legislação Tributária da Bahia (~25 questões)</strong>, <strong>Noções de Informática</strong> e <strong>Raciocínio Lógico-Matemático</strong>.</p>
      </div>
      <div class="card">
        <h3>Legislação Tributária da Bahia</h3>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">É o maior peso da prova. Segundo o edital, abrange:</p>
        <ul style="font-size:13px;color:var(--text-2);line-height:1.7;margin:8px 0 0;padding-left:18px">
          <li>ICMS da Bahia — Lei 7.014/1996</li>
          <li>ITCMD — Lei 4.826/1989</li>
          <li>IPVA — Lei 6.348/1991</li>
          <li>Código Tributário do Estado da Bahia — Lei 3.956/1981</li>
          <li>Simples Nacional — LC 123/2006</li>
          <li>Conselho de Fazenda Estadual — Decreto 7.592/1991</li>
        </ul>
      </div>
      <div class="card">
        <h3>Concurso atual (2026)</h3>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">O concurso de 2026 foi autorizado com cerca de 200 vagas (Auditor e Agente), banca <strong>Cesgranrio</strong>. Até a publicação do edital oficial, o app usa como referência a prova de 2022. <strong>Quando o edital da Cesgranrio sair, as matérias e os pesos serão recalibrados por ele.</strong></p>
      </div>
      <div class="card">
        <h3>Métodos de estudo usados</h3>
        <ul style="font-size:14px;color:var(--text-2);line-height:1.7;margin:0;padding-left:18px">
          <li><strong>Revisão adaptativa (FSRS):</strong> o mesmo algoritmo do Anki. Depois de cada revisão você diz como foi, e o app calcula quando o assunto volta, sem passar da data da prova.</li>
          <li><strong>Ciclo de estudos:</strong> prioriza as matérias pelo peso que tiveram na prova.</li>
          <li><strong>Cronograma semanal:</strong> distribui os tópicos pelos dias de estudo.</li>
        </ul>
      </div>
      <div class="card">
        <h3>Questões e créditos</h3>
        <ul style="font-size:14px;color:var(--text-2);line-height:1.7;margin:0;padding-left:18px">
          <li><strong>Questões da Cesgranrio</strong> (múltipla escolha): provas do Banco do Brasil, Caixa, Eletrobrás, Agerio e Transpetro, do projeto <a href="https://github.com/GabrielRF/QuestoesDeConcursoBot" target="_blank" rel="noopener">QuestoesDeConcursoBot</a>, de Gabriel R. F., licença <strong>GPL-3.0</strong> (o arquivo de questões continua sob essa licença; veja a pasta <code>questoes/</code>).</li>
          <li><strong>Lei seca</strong> (certo/errado): CF, CTN, LC 87/96 e Simples com texto do Planalto e pegadinhas do app Lei Seca.</li>
          <li><strong>Lei 7.014/96 (ICMS da Bahia)</strong>: texto oficial da <a href="https://mbusca.sefaz.ba.gov.br/DITRI/leis/leis_estaduais/legest_1996_7014_icmscomnotas.pdf" target="_blank" rel="noopener">SEFAZ-BA</a>, sem as notas de redação antiga. As pegadinhas dela foram <strong>geradas automaticamente</strong> a partir do texto (o app avisa quando é o caso); em dúvida, vale o texto original.</li>
          <li><strong>Ler a lei</strong>: CF/88 e CTN do <a href="https://github.com/oliveiracarlosadv/Lex-Vade-Mecum" target="_blank" rel="noopener">Lex Vade Mecum</a>, de Carlos Alexandre Albuquerque Oliveira (Lex Tecnologias), CC BY 4.0. O texto das leis é de domínio público.</li>
          <li><strong>Revisão adaptativa</strong>: <a href="https://github.com/open-spaced-repetition/ts-fsrs" target="_blank" rel="noopener">ts-fsrs</a> (MIT). <strong>Arrastar e soltar</strong>: SortableJS (MIT).</li>
          <li><strong>Fontes</strong>: Caveat, Patrick Hand e Nunito (SIL OFL 1.1) e Permanent Marker (Apache 2.0).</li>
          <li><strong>Capa do caderno</strong>: design feito no Canva, a partir do modelo "Caderno de Anotações".</li>
        </ul>
      </div>
      <div class="card">
        <h3>Transparência</h3>
        <p style="font-size:14px;color:var(--text-2);line-height:1.6">Este app é uma ferramenta de <strong>organização</strong>, montada a partir de dados públicos da prova anterior. Ele <strong>não substitui o edital oficial</strong> e o conteúdo é um ponto de partida que pode ser editado e ajustado a qualquer momento.</p>
      </div>
    `;
    ligarBackup();
    if (window.NUVEM) window.NUVEM.ligarCard();
  }

  /* --------------------------- backup -------------------------------------- */
  function ligarBackup() {
    const st = el("dados-status");
    if (st && navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then((ok) => {
        if (ok) st.textContent += " · armazenamento protegido ✅";
      }).catch(() => {});
    }
    el("bk-baixar").addEventListener("click", baixarBackup);
    el("bk-restaurar").addEventListener("click", () => el("bk-arquivo").click());
    el("bk-arquivo").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (f) restaurarBackup(f);
    });
  }
  function baixarBackup() {
    estado.perfil.ultimoBackup = S.hojeISO();
    salvar();
    const blob = new Blob([JSON.stringify(estado)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rumo-sefaz-backup-${S.hojeISO()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Backup salvo na pasta Downloads.");
    renderSobre();
  }
  function restaurarBackup(arquivo) {
    arquivo.text().then((txt) => {
      let dados;
      try { dados = JSON.parse(txt); } catch (e) { dados = null; }
      if (!dados || !Array.isArray(dados.materias) || !Array.isArray(dados.sessoes) || !dados.perfil) {
        modalInfo("Arquivo inválido", "Esse arquivo não parece um backup do Rumo à SEFAZ. Nada foi alterado.");
        return;
      }
      const quando = dados.perfil.ultimoBackup ? dados.perfil.ultimoBackup.split("-").reverse().join("/") : "data desconhecida";
      const bg = abrirModal(`<h3>Restaurar backup?</h3>
        <p class="sub">Backup de <strong>${esc(quando)}</strong>: ${dados.sessoes.length} sessões de estudo e ${(dados.respostas || []).length} questões respondidas.</p>
        <p class="sub">Os dados atuais deste aparelho${window.NUVEM && window.NUVEM.ativo() ? " <strong>e da nuvem</strong>" : ""} serão <strong>substituídos</strong> pelos do backup. O que você fez depois dele se perde. Se estiver em dúvida, baixe um backup de agora antes.</p>
        <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn" id="mod-ok" style="flex:1;background:var(--coral)">Restaurar</button></div>`);
      bg.querySelector("#mod-cancel").onclick = fecharModal;
      bg.querySelector("#mod-ok").onclick = () => {
        if (window.NUVEM) window.NUVEM.forcarEnvio(); // o backup vira a nova verdade também na nuvem
        localStorage.setItem(S.STORE_KEY, JSON.stringify(dados));
        location.reload();
      };
    }).catch(() => modalInfo("Não consegui ler o arquivo", "Tente de novo escolhendo o arquivo .json do backup."));
  }

  /* --------------------------- toast simples ------------------------------- */
  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      t.style.cssText = "position:fixed;left:50%;bottom:110px;transform:translateX(-50%) rotate(-1deg);background:#fbe9b7;color:#2b2b2b;border:2px solid #2b2b2b;border-radius:255px 15px 225px 15px/15px 225px 15px 255px;padding:8px 18px;font-family:'Patrick Hand',cursive;font-size:18px;z-index:70;opacity:0;transition:opacity .2s;box-shadow:2px 3px 0 rgba(43,43,43,.14);pointer-events:none";
      document.body.appendChild(t);
    }
    t.textContent = msg; t.style.opacity = "1";
    setTimeout(() => { t.style.opacity = "0"; }, 1800);
  }

  /* --------------------------- modal --------------------------------------- */
  function fecharModal() {
    const bg = document.getElementById("modal-bg");
    if (bg) bg.remove();
  }
  function abrirModal(innerHTML) {
    fecharModal();
    const bg = document.createElement("div");
    bg.className = "modal-bg"; bg.id = "modal-bg";
    bg.innerHTML = `<div class="modal">${innerHTML}</div>`;
    bg.addEventListener("click", (e) => { if (e.target === bg) fecharModal(); });
    document.body.appendChild(bg);
    return bg;
  }
  function modalNumero(titulo, sub, valor, min, onSave) {
    const bg = abrirModal(`
      <h3>${titulo}</h3><p class="sub">${sub}</p>
      <input type="number" id="mod-num" value="${valor}" min="${min}" />
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>
    `);
    const inp = bg.querySelector("#mod-num");
    inp.focus(); inp.select();
    bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
    bg.querySelector("#mod-ok").addEventListener("click", () => {
      const v = +inp.value;
      if (!isNaN(v)) onSave(Math.max(min, Math.round(v)));
      fecharModal();
    });
  }

  /* --------------------------- ajuda (ⓘ) ----------------------------------- */
  const AJUDA = {
    hoje: { t: "Plano de hoje", d: "São os tópicos que o app escolheu pra você estudar hoje, já priorizando as matérias que mais caem na prova. Terminou um? Toque no quadradinho ✓ pra marcar como concluído." },
    meta: { t: "Meta do dia", d: "Quanto tempo você quer estudar por dia. Você muda isso na aba Cronograma, em \"Horas/dia\"." },
    sequencia: { t: "Sequência 🔥", d: "Quantos dias seguidos você estudou. Estude pelo menos um pouquinho todos os dias pra não zerar a ofensiva!" },
    progresso: { t: "Progresso no edital", d: "A porcentagem do conteúdo que você já concluiu — no total e matéria por matéria. Vai subindo conforme você marca tópicos como estudados." },
    revisoes: { t: "Revisões", d: "Quando você conclui um tópico, ele volta pra revisão depois de alguns dias. Ao revisar, diga como foi: Errei, Difícil, Bom ou Fácil. O app usa o FSRS (o mesmo método do Anki) pra calcular a próxima data: o que você lembra fácil volta mais tarde, o que você erra volta logo. \"Difícil\" volta sempre em 5 dias." },
    backup: { t: "Backup", d: "\"Baixar backup\" salva um arquivo .json com tudo (plano, sessões, anotações, revisões, questões e simulados) na pasta Downloads. Guarde no Drive ou mande pra você no WhatsApp. Se um dia trocar de aparelho ou limpar o navegador, use \"Restaurar backup\" e escolha esse arquivo." },
    anotacoes: { t: "Anotações das aulas", d: "Ao salvar uma sessão (no cronômetro ou no lançamento manual), escreva o que viu, a dúvida ou o que precisa revisar. As observações ficam aqui e no dia correspondente do Histórico. Toque em editar pra corrigir." },
    simulados: { t: "Simulados", d: "Registre cada simulado que fizer (de cursinho, de prova antiga ou do app). O gráfico mostra sua evolução e, se você informar a nota de corte na aba Cronograma, ela aparece como linha de referência." },
    modo: { t: "Ciclo x Semanal", d: "Ciclo de Estudos: uma fila que roda sem parar, ótima pra rotina imprevisível — você estuda o próximo quando dá, sem data fixa. Cronograma Semanal: organiza os tópicos em dias fixos, tipo um calendário." },
    prioridade: { t: "Ordem de estudo", d: "Você estuda primeiro as matérias de prioridade máxima, em rodízio entre elas (sem misturar com as outras). Quando uma delas termina, entra a próxima da fila: primeiro as de prioridade alta, depois média e por último baixa. Dentro de cada grupo, vale a ordem da lista. Toque na etiqueta pra mudar a prioridade ou arraste pelo ⣿ pra mudar a ordem e o grupo: o plano muda na hora, sem desmarcar o que você já fez hoje." },
    ritmo: { t: "Seu ritmo de estudo", d: "Personalize aqui: quantos minutos por dia (Horas/dia), em quais dias da semana (Dias) e quantos tópicos entram em cada dia (Tóp/dia). O plano e a estimativa recalculam na hora." },
    estimativa: { t: "Estimativa", d: "Quanto tempo falta pra cobrir TODO o edital no seu ritmo atual. Se você aumentar as horas, os dias ou os tópicos por dia, esse prazo diminui." },
    cronometro: { t: "Cronômetro", d: "Conta o tempo enquanto você estuda. Quando terminar, escolha a matéria e o tópico e toque em \"Salvar sessão\"." },
    manual: { t: "Lançamento manual", d: "Estudou sem usar o cronômetro? Registre aqui os minutos e as questões que você fez. Dá pra marcar o tópico como concluído de uma vez." },
    media: { t: "Média dos últimos 7 dias", d: "Quanto você estudou por dia, em média, na última semana (contando também os dias sem estudo)." },
    acertos: { t: "Acertos", d: "Sua porcentagem de acertos, somando as questões da aba Questões e as que você lançou à mão no Registrar." },
    hojeReceita: { t: "Plano de hoje", d: "O app monta o dia com o seu tempo: 3h de domingo a sexta e 5h no sábado. Cada tópico ocupa uma sessão de ~45 minutos; os assuntos que quase não caem entram como leitura rápida de 15 minutos. De segunda a sexta tem 15 minutos de leitura da discursiva; no domingo, a escrita como na prova e a revisão da semana. Etiquetas: \"as duas\" serve pra SEFAZ e pra Receita; \"cai muito\" foi muito cobrado pela FGV em 2023." },
    divisao: { t: "Divisão do tempo", d: "Até a prova da Receita, o tempo de tópicos é repartido em três blocos: base comum (matérias das duas provas, no nível da Receita), Legislação da Bahia (pra não esquecer) e matérias só da Receita. Dentro de cada bloco, matéria que vale mais pontos aparece mais vezes, mas toda matéria aparece de tempos em tempos: nenhuma fica zerada. Informática e Igualdade Racial ficam pausadas até o edital da SEFAZ." },
    ritmoReceita: { t: "Seu ritmo", d: "Horas/dia: quanto tempo você tem em cada dia da semana. Sessão: quanto tempo cada tópico ocupa no plano. Modo: desliga o modo Receita e volta pro plano só da SEFAZ." },
    estimativaReceita: { t: "Vai dar tempo?", d: "Compara o tempo de estudo que você tem até a prova da Receita com o tempo que os tópicos pendentes pedem. A fila começa pelo que mais cai, então se não der pra tudo, o que fica de fora é o que quase não cai." },
    discursiva: { t: "Discursiva", d: "Na prova da Receita, a discursiva é 1 questão de Direito Tributário e Previdenciário, de 20 a 30 linhas, valendo 30 pontos (mínimo 15). Aqui você treina um tema por semana: lê de segunda a sexta e, no domingo, escreve à mão em 50 minutos. Depois veja o espelho, toque em \"Pedir correção\" pra copiar o pedido e cole no chat do Claude com a foto da resposta. Lance a nota pra acompanhar a evolução." },
    questoes: { t: "Tipos de questão", d: "Estilo da banca: múltipla escolha de provas reais da Cesgranrio, pra pegar o jeito da banca. Lei seca: certo ou errado com o texto da lei; às vezes o texto vem certinho, às vezes com uma pegadinha trocada. As que você errar ficam guardadas pra refazer." },
  };
  function hlp(chave) {
    return `<button class="help" data-ajuda="${chave}" aria-label="O que é isso?">i</button>`;
  }
  function modalInfo(t, d) {
    const bg = abrirModal(`<h3>${t}</h3><p class="sub">${d}</p><button class="btn primary" id="info-ok" style="width:100%">Entendi</button>`);
    bg.querySelector("#info-ok").addEventListener("click", fecharModal);
  }
  document.body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ajuda]");
    if (b && AJUDA[b.dataset.ajuda]) { modalInfo(AJUDA[b.dataset.ajuda].t, AJUDA[b.dataset.ajuda].d); }
  });

  function modalPrioridade(matId) {
    const m = estado.materias.find((x) => x.id === matId);
    if (!m) return;
    const auto = prioridadeAutomatica(m);
    const opcoes = [
      { v: "auto", nome: "Automático", tag: `sugerido: ${TIER_LABEL[auto]}` },
      { v: "maxima", nome: "Máxima", tag: "estuda primeiro" },
      { v: "alta", nome: "Alta", tag: "entra quando uma máxima terminar" },
      { v: "media", nome: "Média", tag: "entra depois das altas" },
      { v: "baixa", nome: "Baixa", tag: "fica pro final" },
    ];
    const botoes = opcoes.map((o) =>
      `<button data-v="${o.v}" class="${m.prioridade === o.v ? "on" : ""}">${o.nome}${o.tag ? `<span class="tag">${o.tag}</span>` : ""}</button>`
    ).join("");
    const bg = abrirModal(`
      <h3>Prioridade</h3><p class="sub">${m.nome}</p>
      <div class="pick">${botoes}</div>
    `);
    bg.querySelectorAll(".pick button").forEach((b) =>
      b.addEventListener("click", () => {
        m.prioridade = b.dataset.v; replanejarHoje(); salvar(); fecharModal(); renderCronograma(); toast("Prioridade atualizada — o plano já mudou.");
      })
    );
  }

  function modalHoras() {
    let val = estado.perfil.horasPorDiaMin;
    const presets = [30, 60, 90, 120, 150, 180, 240];
    const presetHTML = presets.map((p) => `<button data-min="${p}">${fmtMin(p)}</button>`).join("");
    const bg = abrirModal(`
      <h3>Horas de estudo por dia</h3><p class="sub">Também vira sua meta diária. Toque num valor ou ajuste nos botões.</p>
      <div class="timer"><div class="big" id="h-disp" style="font-size:38px">${fmtMin(val)}</div>
        <div class="ctrls"><button class="btn" id="h-menos">− 15min</button><button class="btn" id="h-mais">+ 15min</button></div>
      </div>
      <div class="daypick" style="margin-top:12px">${presetHTML}</div>
      <div class="btn-row"><button class="btn" id="mod-cancel" style="flex:1">Cancelar</button><button class="btn primary" id="mod-ok" style="flex:1">Salvar</button></div>
    `);
    const disp = bg.querySelector("#h-disp");
    const upd = () => { disp.textContent = fmtMin(val); };
    bg.querySelector("#h-menos").addEventListener("click", () => { val = Math.max(15, val - 15); upd(); });
    bg.querySelector("#h-mais").addEventListener("click", () => { val = Math.min(720, val + 15); upd(); });
    bg.querySelectorAll(".daypick button").forEach((b) => b.addEventListener("click", () => { val = +b.dataset.min; upd(); }));
    bg.querySelector("#mod-cancel").addEventListener("click", fecharModal);
    bg.querySelector("#mod-ok").addEventListener("click", () => {
      estado.perfil.horasPorDiaMin = val; estado.perfil.metaDiariaMin = val; salvar(); fecharModal(); renderCronograma();
    });
  }

  /* --------------------------- roteador ------------------------------------ */
  const RENDER = { hoje: renderHoje, cronograma: renderCronograma, discursiva: renderDiscursiva, questoes: renderQuestoes, registrar: renderRegistrar, revisoes: renderRevisoes, simulados: renderSimulados, historico: renderHistorico, sobre: renderSobre };
  function irPara(view) {
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    el("view-" + view).classList.add("active");
    document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
    (RENDER[view] || renderHoje)();
    window.scrollTo(0, 0);
  }
  document.getElementById("nav").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (b) irPara(b.dataset.view);
  });
  // cronômetro flutuante: abre a tela Registrar (onde dá pra pausar e salvar)
  el("float-timer").addEventListener("click", () => irPara("registrar"));
  // etiqueta do topo (edital / contagem regressiva): abre os dados da prova
  el("chip-prova").addEventListener("click", modalProva);
  el("chip-receita").addEventListener("click", () => irPara("cronograma"));
  // ao voltar pro app (ex.: tablet desbloqueado), atualiza o relógio na hora
  document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizaTimer(); });

  /* --------------------------- primeiro uso: nome -------------------------- */
  function pedirNome() {
    const bg = abrirModal(`
      <h3>Bem-vinda! 👋</h3><p class="sub">Qual o seu nome? (aparece na tela inicial)</p>
      <input type="text" id="mod-nome" placeholder="seu nome" />
      <div class="btn-row"><button class="btn" id="mod-skip" style="flex:1">Agora não</button><button class="btn primary" id="mod-ok" style="flex:1">Começar</button></div>
    `);
    bg.querySelector("#mod-nome").focus();
    const salvarNome = () => {
      const n = bg.querySelector("#mod-nome").value.trim();
      if (n) { estado.perfil.nome = n; salvar(); renderHoje(); }
      fecharModal();
    };
    bg.querySelector("#mod-ok").addEventListener("click", salvarNome);
    bg.querySelector("#mod-skip").addEventListener("click", fecharModal);
    bg.querySelector("#mod-nome").addEventListener("keydown", (e) => { if (e.key === "Enter") salvarNome(); });
  }
  // capa do caderno: aparece uma vez por dia ao abrir o app (toque pra abrir)
  function mostrarCapa(depois) {
    if (el("splash")) return;
    const s = document.createElement("div");
    s.className = "splash"; s.id = "splash";
    s.innerHTML = `<img src="img/capa.jpg" alt="Capa: Rumo à SEFAZ, caderno de estudos" /><button class="btn">abrir o caderno ✏️</button>`;
    document.body.appendChild(s);
    s.addEventListener("click", () => {
      estado.perfil.capaVista = S.hojeISO(); salvar();
      s.classList.add("saindo");
      setTimeout(() => { s.remove(); if (depois) depois(); }, 350);
    }, { once: true });
  }
  const depoisDaCapa = () => { if (!estado.perfil.nome) setTimeout(pedirNome, 150); };
  if (estado.perfil.capaVista !== S.hojeISO()) mostrarCapa(depoisDaCapa);
  else depoisDaCapa();

  /* --------------------------- service worker ------------------------------ */
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // pede ao navegador pra tratar os dados como permanentes (o Android não limpa sozinho)
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((ok) => { if (!ok) navigator.storage.persist().catch(() => {}); }).catch(() => {});
  }

  /* --------------------------- ponte com a nuvem (nuvem.js) ---------------- */
  function baixarJSON(obj, nome) {
    const blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function telaAtual() {
    const v = document.querySelector(".view.active");
    return v ? v.id.replace("view-", "") : "hoje";
  }
  function rerender() {
    const v = telaAtual();
    // não atrapalha uma sessão de questões em andamento
    if (v === "questoes" && typeof qSessao !== "undefined" && qSessao && !qSessao.fim) { atualizarChip(); return; }
    (RENDER[v] || renderHoje)();
    atualizarChip(); garantirTick(); atualizaTimer();
  }
  window.RUMO = {
    obter: () => estado,
    substituir(novo) {
      estado = novo;
      normalizar();
      migrarReceita();
      S.salvarEstado(estado);
      rerender();
    },
    rerender, abrirModal, fecharModal, modalInfo, toast, esc, baixarJSON,
  };

  // inicial
  migrarPrioridadesV10();
  migrarReceita();
  renderHoje();
  atualizarChip();
  garantirTick();
  atualizaTimer();
})();
