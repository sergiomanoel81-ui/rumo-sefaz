/* ===========================================================================
   Rumo à SEFAZ — modo Receita Federal (v13)
   Concurso Receita Federal 2026/2027, Analista-Tributário, banca FGV.
   Prova prevista para 21/03/2027.

   Ordem dos tópicos = o que mais cai primeiro (incidência nas provas FGV 2023
   de Analista e Auditor), com os pré-requisitos (base) na frente.
   inc: "alta" (cai muito) | "media" | "baixa" (leitura rápida de 15 min)
   sh: true = assunto novo, sem prova anterior pra medir
   Os ids são fixos (não aleatórios) pra que dois aparelhos sincronizados pela
   nuvem tenham as mesmas matérias e tópicos, sem duplicar.
   =========================================================================== */
(function () {
  const t = (nome, inc, extra) => Object.assign({ nome, inc }, extra || {});
  const B = { base: true };
  const SH = { sh: true };

  // Matérias que só a Receita cobra
  const MATERIAS = [
    {
      key: "adu", nome: "Legislação Aduaneira", pesoQ: 22, peso: 44,
      topicos: [
        t("Imposto de Importação: incidência, fato gerador, contribuintes e base de cálculo", "alta"),
        t("Valoração aduaneira (Acordo de Valoração da OMC)", "alta"),
        t("Imposto de Exportação, IPI-Importação, PIS/Cofins-Importação e Taxa Siscomex", "alta"),
        t("Isenções e reduções do II; imunidades na importação", "alta"),
        t("Regimes especiais: trânsito aduaneiro, admissão temporária e entreposto", "alta"),
        t("Drawback (suspensão, isenção e restituição) e Recof", "alta"),
        t("Outros regimes: Repetro, Reporto, Repex, exportação temporária, DAC/DAF, loja franca", "alta"),
        t("Despacho aduaneiro de importação e de exportação", "media"),
        t("Controle de mercadorias: bagagem, remessas postais e recintos alfandegados", "media"),
        t("Áreas especiais: Zona Franca de Manaus, áreas de livre comércio e ZPE", "media"),
        t("Jurisdição aduaneira: zona primária e secundária; controle de veículos", "baixa"),
        t("Infrações e penalidades: perdimento, multas e sanções administrativas", "baixa"),
        t("Contencioso aduaneiro (perdimento e Decreto 70.235)", "baixa"),
        t("Facilitação de comércio (AFC/OMC) e Programa OEA", "baixa", SH),
      ],
    },
    {
      key: "ltf", nome: "Legislação Tributária Federal", pesoQ: 22, peso: 44,
      topicos: [
        t("Imposto de Renda: noções gerais e Regulamento (RIR/2018)", "alta", B),
        t("IRPJ: lucro real, presumido e arbitrado; estimativa mensal", "alta"),
        t("IRPJ: adições, exclusões, compensação de prejuízos e lucros no exterior", "alta"),
        t("CSLL: base de cálculo e regras comuns ao IRPJ", "alta"),
        t("IRPF: rendimentos tributáveis, isentos e deduções", "alta"),
        t("IRPF: ganho de capital (inclusive criptoativos) e carnê-leão", "alta"),
        t("IPI: incidência, fato gerador, contribuintes e equiparados", "media"),
        t("IPI: base de cálculo, alíquotas (TIPI) e não cumulatividade", "media"),
        t("ITR: área tributável, VTN e convênios com municípios", "media"),
        t("CIDE-Combustíveis e CIDE-Royalties", "media"),
        t("PIS/Pasep e Cofins: regimes cumulativo e não cumulativo; exclusões", "media"),
        t("CBS e Imposto Seletivo (LC 214/2025)", "media", SH),
        t("IOF: crédito, câmbio, seguro e títulos", "baixa"),
        t("IRRF: retenções na fonte", "baixa"),
      ],
    },
    {
      key: "prev", nome: "Direito Previdenciário", pesoQ: 8, peso: 16,
      topicos: [
        t("Seguridade social: conceito, princípios e organização", "media", B),
        t("Financiamento: contribuições da empresa e do empregador (cota patronal)", "alta"),
        t("Financiamento: RAT/SAT, FAP e contribuição residual", "alta"),
        t("Contribuições dos segurados e do empregador doméstico", "alta"),
        t("Arrecadação e recolhimento; prazos", "alta"),
        t("Responsabilidade solidária; retenção de 11% na cessão de mão de obra", "alta"),
        t("Salário de contribuição: parcelas que integram e que não integram", "media"),
        t("Segurados obrigatórios e facultativos; filiação e inscrição", "media"),
        t("Dependentes; qualidade de segurado; carência", "baixa"),
        t("Decadência e prescrição das contribuições", "baixa"),
        t("Isenções (entidades beneficentes, LC 187/2021) e parcelamentos", "baixa"),
        t("Crimes contra a Previdência e ilícito tributário previdenciário", "baixa"),
        t("Origem e evolução legislativa da seguridade", "baixa"),
        t("RPPS e previdência complementar na Constituição", "baixa"),
      ],
    },
    {
      key: "dados", nome: "Fluência em Dados", pesoQ: 10, peso: 10,
      topicos: [
        t("Fluência em dados: conceitos, atributos e métricas", "media", B),
        t("Análise de dados: descritiva, preditiva e prescritiva; agrupamentos e projeções", "alta"),
        t("Aprendizado de máquina: supervisionado, não supervisionado e métricas", "alta"),
        t("Inteligência artificial, IA generativa, LLMs e IA responsável", "alta"),
        t("Bancos de dados relacionais e modelagem", "alta"),
        t("SQL: consultas, NULL, junções e triggers", "alta"),
        t("Processamento de linguagem natural", "media"),
        t("Bancos NoSQL", "media"),
        t("Python: leitura de código e bibliotecas de dados", "media"),
        t("R e bibliotecas de visualização (Python, R e JavaScript)", "media"),
        t("ETL, Business Intelligence e Data Warehouse", "media"),
        t("Governança e qualidade de dados", "media", SH),
        t("Big Data: arquitetura, Hadoop e Spark", "baixa"),
        t("Ciência de dados: ciclo de vida e papéis", "baixa"),
        t("Computação em nuvem e plataformas de Big Data", "baixa", SH),
        t("Segurança da informação e privacidade aplicadas a dados", "baixa"),
        t("Microsoft Fabric e versionamento de código (Git)", "baixa", SH),
        t("Política de IA da Receita (Portaria RFB 647/2026)", "baixa", SH),
      ],
    },
    {
      key: "ing", nome: "Língua Inglesa", pesoQ: 8, peso: 8,
      topicos: [
        t("Leitura: ideia principal, inferência e propósito do texto", "alta"),
        t("Vocabulário em contexto, falsos cognatos e expressões", "alta"),
        t("Treino de leitura com questões FGV", "alta"),
        t("Conectivos e referência (pronomes) no texto", "media"),
        t("Tempos verbais e modais no texto", "baixa"),
        t("Phrasal verbs e expressões idiomáticas", "baixa"),
      ],
    },
    {
      key: "admg", nome: "Administração Geral, Pública e Finanças Públicas", pesoQ: 8, peso: 8,
      topicos: [
        t("Planejamento estratégico e ferramentas (SWOT, BCG, BSC, mapa estratégico)", "alta"),
        t("Modelos de administração pública e reformas (burocrático, gerencial, pós-burocrático)", "media"),
        t("Governança, accountability, transparência e gestão por resultados", "media"),
        t("Políticas públicas: ciclo, avaliação e indicadores", "media"),
        t("Gestão de processos e da qualidade (QFD, excelência no serviço público)", "media"),
        t("Gestão de projetos", "media"),
        t("Gestão de riscos", "media"),
        t("Finanças públicas: funções alocativa, distributiva e estabilizadora", "media", SH),
        t("Receitas públicas: ingressos, classificações e fontes de financiamento", "media", SH),
        t("Organização, direção, liderança e motivação", "baixa"),
        t("Controle e indicadores de desempenho", "baixa"),
        t("Gestão de pessoas: desempenho e competências", "baixa"),
        t("Comunicação, conflitos e negociação", "baixa"),
        t("Governo eletrônico, participação e atendimento", "baixa"),
      ],
    },
  ];

  // Tópicos que a Receita cobra a mais nas matérias em comum (entram como "Receita")
  const EXTRAS = {
    "Direito Tributário": [
      t("Crédito tributário: constituição e modalidades de lançamento", "alta"),
      t("Decadência e prescrição", "alta"),
      t("Suspensão da exigibilidade (parcelamento, depósito, liminares)", "alta"),
      t("Extinção e exclusão do crédito tributário", "alta"),
      t("Responsabilidade: sucessores, terceiros, infrações e denúncia espontânea", "media"),
      t("Competência tributária e papel da lei complementar", "media"),
      t("Certidões negativas e positivas com efeito de negativa", "media"),
      t("IBS e CBS: regras constitucionais (EC 132/2023)", "media", SH),
      t("Garantias e privilégios do crédito; preferências na falência", "baixa"),
      t("Administração tributária: fiscalização, sigilo e dívida ativa", "baixa"),
      t("Processo administrativo fiscal (Decreto 70.235/1972)", "baixa"),
      t("Código de Defesa do Contribuinte (LC 225/2026)", "baixa", SH),
      t("Crimes contra a ordem tributária e medida cautelar fiscal", "baixa"),
    ],
    "Direito Constitucional": [
      t("Finanças públicas e orçamento na Constituição (arts. 163 a 169)", "alta"),
      t("Controle de constitucionalidade", "alta"),
      t("Teoria da Constituição, poder constituinte e emendas", "media"),
      t("Poder Legislativo, processo legislativo e fiscalização (TCU)", "media"),
      t("Ordem econômica e financeira", "baixa"),
      t("Poder Judiciário e funções essenciais à Justiça", "baixa"),
      t("ADCT e disposições constitucionais gerais", "baixa"),
    ],
    "Direito Administrativo": [
      t("Licitações e contratos (Lei 14.133/2021)", "alta"),
      t("Lei 8.112/1990: servidores federais e processo disciplinar", "alta"),
      t("Processo administrativo federal (Lei 9.784/1999)", "media"),
      t("LGPD e Lei de Acesso à Informação", "media"),
      t("Consórcios públicos, PPPs e terceiro setor", "baixa"),
    ],
    "Contabilidade Geral": [
      t("Estoques e operações com mercadorias (NBC TG 16)", "alta"),
      t("Imobilizado e depreciação (NBC TG 27)", "alta"),
      t("Redução ao valor recuperável (CPC 01)", "media"),
      t("Investimentos: coligadas (MEP) e propriedade para investimento", "media"),
      t("Provisões, passivos e ativos contingentes (NBC TG 25)", "media"),
      t("Patrimônio líquido: reservas, dividendos, JCP e ajuste de avaliação patrimonial", "media"),
      t("Estrutura conceitual (NBC TG 00)", "media"),
      t("DFC e DVA", "media"),
      t("DMPL e DRA", "baixa"),
      t("Intangível (NBC TG 04)", "baixa"),
      t("Tributos sobre o lucro e receita de contrato com cliente (CPC 32 e 47)", "baixa"),
    ],
    "Estatística": [
      t("Variáveis aleatórias discretas e esperança", "media"),
      t("Distribuições de Poisson e exponencial; Teorema Central do Limite", "media"),
      t("Regressão linear múltipla e logística", "baixa"),
    ],
    "Raciocínio Lógico-Matemático": [
      t("Probabilidade (condicional e Bayes)", "alta"),
      t("Análise combinatória", "media"),
      t("Múltiplos, divisores, MMC e MDC", "media"),
      t("Plano cartesiano", "media"),
      t("Juros simples e compostos", "baixa"),
      t("Geometria espacial", "baixa"),
    ],
    "Língua Portuguesa": [
      t("Tipos textuais e argumentação", "alta"),
      t("Inferências e relações lógicas no texto", "alta"),
    ],
  };

  // Etiquetas dos tópicos que ela já tinha (SEFAZ), pela incidência na Receita.
  // [regex do nome, inc, prova ("ambas" | "sefaz"), base?]
  const REGRAS = {
    "Direito Tributário": [
      [/conceito e classifica/i, "alta", "ambas", true],
      [/princípios e limitações/i, "alta", "ambas"],
      [/normas gerais e fontes/i, "media", "ambas", true],
      [/obrigação tributária/i, "media", "ambas", true],
      [/fato gerador/i, "media", "ambas", true],
      [/sujeição/i, "media", "ambas"],
      [/vigência|interpretação/i, "media", "ambas"],
      [/capacidade e domic/i, "baixa", "ambas"],
      [/tributos da união|repartição/i, "baixa", "ambas"],
    ],
    "Língua Portuguesa": [
      [/interpretação/i, "alta", "ambas"],
      [/coesão|reescrita/i, "alta", "ambas"],
      [/semântica/i, "media", "ambas"],
      [/.*/, "baixa", "ambas"],
    ],
    "Direito Constitucional": [
      [/art\. 5|remédios|organização do estado|administração pública/i, "media", "ambas"],
      [/.*/, "baixa", "ambas"],
    ],
    "Direito Administrativo": [
      [/conceito, fontes/i, "media", "ambas", true],
      [/bens públicos|intervenção/i, "baixa", "ambas"],
      [/.*/, "media", "ambas"],
    ],
    "Contabilidade Geral": [
      [/conceitos, objetivos|patrimônio:|atos e fatos|contas:|escrituração|balancete/i, "media", "ambas", true],
      [/balanço patrimonial|resultado do exercício/i, "media", "ambas", true],
      [/NBC TSP/i, "baixa", "sefaz"],
      [/.*/, "media", "ambas"],
    ],
    "Estatística": [
      [/variáveis quantitativas|frequências/i, "media", "ambas", true],
      [/posição|dispersão/i, "alta", "ambas"],
      [/amostragem|séries temporais/i, "baixa", "ambas"],
      [/.*/, "media", "ambas"],
    ],
    "Raciocínio Lógico-Matemático": [
      [/contagem|probabilidade/i, "alta", "ambas"],
      [/porcentagem|proporcional|gráficos e tabelas|conjuntos/i, "media", "ambas"],
      [/.*/, "baixa", "ambas"],
    ],
  };

  // Em que bloco do plano cada matéria entra no modo Receita
  const GRUPOS = {
    "Direito Tributário": "comum", "Língua Portuguesa": "comum", "Direito Constitucional": "comum",
    "Direito Administrativo": "comum", "Contabilidade Geral": "comum", "Estatística": "comum",
    "Raciocínio Lógico-Matemático": "comum",
    "Legislação Tributária Estadual (BA)": "ba",
    "Noções de Informática": "pausada", "Noções de Igualdade Racial": "pausada",
  };
  // Peso de cada matéria dentro do bloco (pontos na prova da Receita:
  // básicas valem 1 ponto por questão, específicas 2)
  const PESOS = {
    "Contabilidade Geral": 32, "Direito Tributário": 24, "Língua Portuguesa": 10,
    "Direito Constitucional": 8, "Direito Administrativo": 8,
    "Raciocínio Lógico-Matemático": 4, "Estatística": 4,
    "Legislação Tributária Estadual (BA)": 25,
  };

  /* ---------------------------- Discursiva -------------------------------- */
  // Um tema por semana, de segunda a domingo. Semana 1 começa em 21/12/2026.
  // A última semana (15 a 21/03) é de revisão: o domingo é o dia da prova.
  const TEMAS = [
    {
      area: "Tributário", titulo: "Lançamento, decadência e prescrição",
      base: "CTN arts. 142 a 150 e 173 a 174",
      regras: "Lançamento é ato privativo da autoridade administrativa (art. 142). Modalidades: de ofício (art. 149), por declaração (art. 147) e por homologação (art. 150). Decadência: regra geral do art. 173, I (conta do 1º dia do exercício seguinte). No lançamento por homologação com pagamento, 5 anos do fato gerador (art. 150, §4º). Prescrição: 5 anos da constituição definitiva (art. 174).",
      excecoes: "Dolo, fraude ou simulação afastam o art. 150, §4º e levam ao art. 173, I. Sem nenhum pagamento antecipado também vale o art. 173, I (Súmula 555 do STJ). A declaração do contribuinte (DCTF, GFIP) já constitui o crédito e dispensa lançamento (Súmula 436 do STJ).",
      enunciado: "A empresa Alfa Ltda. declarou e pagou a menor a Cofins de março de 2020, tributo sujeito a lançamento por homologação. Em agosto de 2025, a fiscalização lavrou auto de infração exigindo a diferença, sem apontar dolo, fraude ou simulação. Em sua defesa, a empresa alegou decadência. Com base no CTN e na jurisprudência do STJ: a) explique as modalidades de lançamento; b) diga se houve decadência, indicando a regra aplicável e o termo inicial; c) indique se a resposta mudaria se nada tivesse sido pago ou se houvesse fraude comprovada.",
      espelho: [
        ["Conceito de lançamento (art. 142) e as três modalidades: de ofício, por declaração e por homologação", 6],
        ["Cofins: lançamento por homologação; com pagamento parcial, 5 anos contados do fato gerador (art. 150, §4º)", 8],
        ["Conclusão: a decadência se consumou em março de 2025; o auto de agosto de 2025 é extemporâneo", 5],
        ["Sem pagamento ou com fraude: art. 173, I (Súmula 555 do STJ); prazo até 31/12/2025, então não haveria decadência", 5],
      ],
    },
    {
      area: "Previdenciário", titulo: "Contribuições da empresa, RAT e FAP",
      base: "CF art. 195; Lei 8.212/1991 arts. 22 e 23; Decreto 3.048/1999 art. 202-A",
      regras: "A empresa contribui com 20% sobre a remuneração de empregados e avulsos e 20% sobre o que paga a contribuintes individuais que lhe prestam serviço (art. 22, I e III). O RAT (antigo SAT) é de 1%, 2% ou 3%, conforme o risco da atividade preponderante (art. 22, II). O FAP multiplica essa alíquota por um fator de 0,5 a 2,0, conforme o histórico de acidentes da empresa.",
      excecoes: "Bancos e instituições financeiras pagam adicional de 2,5% (art. 22, §1º). A atividade preponderante é aferida por estabelecimento com CNPJ próprio (Súmula 351 do STJ). Há adicional de 6, 9 ou 12% para financiar a aposentadoria especial.",
      enunciado: "A Beta S.A., indústria têxtil com 300 empregados, contrata também consultores autônomos. A fiscalização exigiu o RAT com alíquota de 3%, aplicada à empresa inteira, além do FAP. A empresa sustenta que cada estabelecimento seu tem atividade própria. Explique: a) as contribuições patronais devidas sobre a folha dos empregados e sobre os pagamentos aos autônomos; b) como se define a alíquota do RAT e qual o papel do FAP; c) se a tese da empresa sobre os estabelecimentos procede.",
      espelho: [
        ["20% sobre a remuneração dos empregados (art. 22, I) e 20% sobre os pagamentos a contribuintes individuais (art. 22, III)", 8],
        ["RAT de 1%, 2% ou 3% pelo grau de risco da atividade preponderante (art. 22, II)", 6],
        ["FAP de 0,5 a 2,0 multiplicando a alíquota do RAT, conforme o desempenho acidentário", 5],
        ["Súmula 351 do STJ: alíquota aferida por estabelecimento com CNPJ próprio; a tese procede", 5],
      ],
    },
    {
      area: "Tributário", titulo: "Responsabilidade tributária",
      base: "CTN arts. 128 a 138",
      regras: "Sucessão: imóveis (art. 130), espólio e herdeiros (art. 131), fusão e incorporação (art. 132), aquisição de fundo de comércio (art. 133: responde integralmente se o alienante para a atividade; subsidiariamente se continua). Responsabilidade de terceiros (arts. 134 e 135). Responsabilidade por infrações (art. 136) e denúncia espontânea (art. 138).",
      excecoes: "Alienação judicial em falência ou recuperação judicial não gera sucessão (art. 133, §1º), salvo nos casos de fraude do §2º. Não há denúncia espontânea depois de iniciada a fiscalização, nem para tributo declarado e pago com atraso (Súmula 360 do STJ). Para o art. 135, o simples não pagamento não basta: é preciso excesso de poderes ou infração à lei (Súmula 430 do STJ).",
      enunciado: "A Gama Ltda. comprou, em leilão no processo de falência da Delta Ltda., um estabelecimento comercial e continuou a mesma atividade. Meses depois, recebeu cobrança de tributos federais devidos pela Delta antes da compra. Ao mesmo tempo, o sócio-gerente da Delta foi incluído na cobrança só porque a empresa deixou de pagar os tributos. Com base no CTN, analise: a) a responsabilidade da Gama; b) a do sócio-gerente; c) em que situação a Gama responderia pelos tributos.",
      espelho: [
        ["Regra do art. 133: quem adquire fundo de comércio responde integral ou subsidiariamente", 6],
        ["Exceção do art. 133, §1º: alienação judicial em falência não gera sucessão; a Gama não responde", 8],
        ["Sócio-gerente: o art. 135 exige excesso de poderes ou infração à lei; o inadimplemento sozinho não basta (Súmula 430 do STJ)", 6],
        ["A Gama responderia se fosse sócia, parente ou agente do falido (art. 133, §2º)", 4],
      ],
    },
    {
      area: "Previdenciário", titulo: "Segurados obrigatórios e facultativos",
      base: "Lei 8.212/1991 arts. 12 e 14; Lei 8.213/1991 arts. 11 e 13",
      regras: "Há cinco categorias de segurados obrigatórios: empregado, empregado doméstico, contribuinte individual, trabalhador avulso e segurado especial. Facultativo é quem tem mais de 16 anos, não exerce atividade remunerada e se filia por vontade própria. A filiação decorre automaticamente do exercício de atividade remunerada; a inscrição é o cadastro formal.",
      excecoes: "Quem exerce mais de uma atividade se filia por todas. Quem é segurado obrigatório não pode ser facultativo. O ministro de confissão religiosa é contribuinte individual. O segurado especial (produtor rural em economia familiar) contribui sobre a receita da comercialização da produção.",
      enunciado: "Carla trabalha com carteira assinada numa loja e, à noite, dá aulas particulares como professora autônoma. O pai dela é pequeno produtor rural e trabalha só com a esposa na terra da família. O irmão de Carla, Davi, tem 17 anos, é estudante, não trabalha e quer contribuir para o INSS. Classifique, à luz da legislação previdenciária: a) Carla, em cada atividade; b) o pai dela; c) Davi. Depois, d) explique a diferença entre filiação e inscrição.",
      espelho: [
        ["Carla: empregada (loja) e contribuinte individual (aulas); filia-se e contribui pelas duas atividades", 8],
        ["Pai: segurado especial, produtor rural em regime de economia familiar; contribui sobre a comercialização", 6],
        ["Davi: segurado facultativo, permitido a partir dos 16 anos", 4],
        ["Filiação é o vínculo automático pela atividade remunerada; inscrição é o cadastro formal no RGPS", 6],
      ],
    },
    {
      area: "Tributário", titulo: "Suspensão, extinção e certidões",
      base: "CTN arts. 151, 155-A, 156, 205 e 206",
      regras: "Suspendem a exigibilidade (art. 151): moratória, depósito do montante integral, reclamações e recursos administrativos, liminar em mandado de segurança, tutela em outras ações e parcelamento. Extinguem o crédito (art. 156): pagamento, compensação, transação, remissão, prescrição e decadência, conversão do depósito em renda, entre outras. Com o crédito suspenso ou garantido, emite-se certidão positiva com efeitos de negativa (art. 206).",
      excecoes: "A suspensão não dispensa as obrigações acessórias (art. 151, parágrafo único). O parcelamento não extingue o crédito e, salvo lei em contrário, não exclui juros e multas (art. 155-A, §1º). Quem paga crédito já prescrito tem direito à restituição, porque a prescrição extingue o crédito.",
      enunciado: "A Ômega Ltda. tem três débitos federais: o primeiro foi impugnado administrativamente no prazo; o segundo está num parcelamento com parcelas em dia; o terceiro está inscrito em dívida ativa, sem garantia. A empresa precisa de certidão de regularidade fiscal para participar de uma licitação. Explique: a) a situação de cada débito quanto à exigibilidade; b) que certidão pode ser emitida hoje; c) o que a empresa precisa fazer para conseguir uma certidão que lhe permita participar.",
      espelho: [
        ["Impugnação e parcelamento suspendem a exigibilidade (art. 151, III e VI), sem extinguir o crédito", 8],
        ["O débito inscrito e sem garantia está plenamente exigível", 4],
        ["Hoje só cabe certidão positiva; a positiva com efeitos de negativa (art. 206) exige todos os débitos suspensos ou garantidos", 6],
        ["Saídas: pagar, parcelar, depositar o montante integral ou garantir em execução (penhora)", 6],
      ],
    },
    {
      area: "Previdenciário", titulo: "Salário de contribuição",
      base: "Lei 8.212/1991 art. 28, inclusive o §9º",
      regras: "Para o empregado, salário de contribuição é o total da remuneração do mês destinada a retribuir o trabalho, incluindo gorjetas e ganhos habituais (art. 28, I). O limite mínimo é o salário mínimo (ou piso) e o máximo é o teto do RGPS. O 13º salário integra, mas contribui em separado (art. 28, §7º).",
      excecoes: "Não integram (art. 28, §9º), entre outras: benefícios previdenciários (exceto salário-maternidade), férias indenizadas e o terço correspondente, abono de férias, participação nos lucros paga conforme lei específica, vale-transporte, diárias de viagem e prêmios e abonos (alínea z).",
      enunciado: "Marcos, empregado de uma escola particular, recebeu neste mês: salário de R$ 6.000,00; horas extras de R$ 800,00; abono pecuniário de 10 dias de férias; vale-transporte; participação nos lucros paga conforme a Lei 10.101/2000; e um prêmio por desempenho. Indique, com fundamento, quais parcelas integram o salário de contribuição de Marcos, quais não integram e qual o limite máximo aplicável.",
      espelho: [
        ["Conceito: remuneração destinada a retribuir o trabalho (art. 28, I); salário e horas extras integram", 6],
        ["Abono de férias, vale-transporte e PLR conforme a lei específica não integram (art. 28, §9º)", 8],
        ["Prêmio por desempenho não integra (art. 28, §9º, z, e art. 457, §2º, da CLT)", 4],
        ["Limite máximo: teto do RGPS; limite mínimo: salário mínimo", 6],
      ],
    },
    {
      area: "Tributário", titulo: "Imunidades tributárias",
      base: "CF art. 150, VI e §§ 2º a 4º; CTN art. 14; EC 132/2023",
      regras: "Imunidades de impostos: recíproca (entes, autarquias e fundações), templos e entidades religiosas (inclusive suas organizações assistenciais e beneficentes, após a EC 132/2023), partidos, sindicatos de trabalhadores, entidades de educação e assistência sem fins lucrativos (requisitos do art. 14 do CTN), livros, jornais, periódicos e o papel para impressão, e fonogramas musicais nacionais.",
      excecoes: "Imunidade do art. 150, VI é só de impostos: taxas e contribuições continuam devidas. Imóvel de entidade imune alugado a terceiros continua imune se o aluguel é aplicado nas finalidades da entidade (entendimento do STF; Súmula Vinculante 52 para as entidades do art. 150, VI, c). Livro eletrônico e leitores digitais são imunes (Súmula Vinculante 57). Estatais que exploram atividade econômica em concorrência não têm imunidade recíproca.",
      enunciado: "A igreja Luz é dona de dois imóveis: o templo e uma casa alugada a terceiros, cujo aluguel custeia as atividades da igreja. A Prefeitura cobra IPTU da casa, e a União exige da igreja uma taxa de fiscalização. Uma editora vizinha importou leitores de livros digitais e foi cobrada de Imposto de Importação. Analise cada cobrança à luz das imunidades tributárias.",
      espelho: [
        ["A imunidade dos templos (art. 150, VI, b) alcança patrimônio, renda e serviços ligados às finalidades essenciais (§4º)", 6],
        ["Imóvel alugado continua imune se a renda é aplicada nas finalidades da entidade (STF); o IPTU é indevido", 7],
        ["A imunidade é só de impostos: a taxa de fiscalização é devida", 5],
        ["Livro eletrônico e leitores digitais são imunes (Súmula Vinculante 57); o II é indevido", 6],
      ],
    },
    {
      area: "Previdenciário", titulo: "Arrecadação e retenção de 11%",
      base: "Lei 8.212/1991 arts. 30, 31 e 33",
      regras: "A empresa desconta a contribuição dos empregados da remuneração e recolhe, junto com a sua, até o dia 20 do mês seguinte (art. 30, I, b). Na cessão de mão de obra e na empreitada, a contratante retém 11% do valor bruto da nota fiscal e recolhe em nome da prestadora (art. 31).",
      excecoes: "O desconto da contribuição do empregado se presume feito: a empresa responde mesmo que não tenha descontado (art. 33, §5º). A retenção de 11% é uma antecipação que a prestadora compensa com o que deve sobre a própria folha. Se o dia 20 não for útil, o recolhimento é antecipado para o dia útil anterior.",
      enunciado: "A rede Comercial XPTO contrata empresas de limpeza e vigilância, cujos empregados trabalham dentro das lojas. A fiscalização autuou a XPTO por não ter retido nem recolhido valores relativos a esses contratos. A XPTO alega que a responsabilidade pelas contribuições é só das prestadoras. Analise: a) a obrigação da XPTO e sua base legal; b) a natureza e o percentual da retenção; c) o que acontece com o valor retido para a prestadora; d) o prazo de recolhimento.",
      espelho: [
        ["Cessão de mão de obra: a contratante deve reter 11% do valor bruto da nota fiscal (art. 31)", 8],
        ["A retenção é obrigação da contratante; a XPTO responde pelo que não reteve; a tese não procede", 6],
        ["O valor retido é compensado pela prestadora com as contribuições sobre a folha dela", 4],
        ["Recolhimento até o dia 20 do mês seguinte, antecipando se não houver expediente bancário", 6],
      ],
    },
    {
      area: "Tributário", titulo: "Espécies tributárias",
      base: "CF arts. 145 a 149-A; CTN arts. 3º a 5º e 77 a 82",
      regras: "Tributo é definido no art. 3º do CTN, e sua natureza vem do fato gerador (art. 4º). Espécies: impostos (não vinculados), taxas (poder de polícia ou serviço público específico e divisível), contribuição de melhoria (valorização de imóvel por obra pública, limitada ao custo da obra e ao acréscimo de valor de cada imóvel), empréstimos compulsórios (só a União, por lei complementar) e contribuições especiais.",
      excecoes: "Empréstimo compulsório para calamidade ou guerra não respeita a anterioridade; o de investimento público urgente respeita (art. 148). Medida provisória não pode tratar de matéria de lei complementar (art. 62, §1º, III). Taxa não pode ter base de cálculo própria de imposto (art. 145, §2º; Súmula Vinculante 29). Contribuição de melhoria exige os requisitos do art. 82 do CTN.",
      enunciado: "O Município Alfa asfaltou uma avenida e quer cobrar dos moradores o custo da obra. A União, diante de um investimento público urgente em energia, pretende instituir empréstimo compulsório por medida provisória, cobrando-o já no mês seguinte. Analise: a) que tributo o Município pode usar, seus requisitos e limites; b) a validade do empréstimo compulsório pretendido; c) o critério que define a natureza jurídica de um tributo.",
      espelho: [
        ["Contribuição de melhoria: o fato gerador é a valorização imobiliária decorrente da obra (art. 81 do CTN)", 6],
        ["Requisitos do art. 82 e limites: custo total da obra e acréscimo de valor de cada imóvel", 6],
        ["Empréstimo compulsório exige lei complementar (MP não pode) e, para investimento urgente, respeita a anterioridade (art. 148, II)", 8],
        ["A natureza jurídica é definida pelo fato gerador; nome e destino do dinheiro não importam (art. 4º do CTN)", 4],
      ],
    },
    {
      area: "Previdenciário", titulo: "Seguridade social e contribuição residual",
      base: "CF arts. 194 e 195, §§ 4º a 7º; CF art. 154, I",
      regras: "Seguridade social é o conjunto integrado de ações de saúde, previdência e assistência social (art. 194). Princípios do parágrafo único: universalidade, uniformidade e equivalência entre urbanos e rurais, seletividade e distributividade, irredutibilidade dos benefícios, equidade no custeio, diversidade da base de financiamento e gestão democrática. É financiada por toda a sociedade (art. 195).",
      excecoes: "Previdência é contributiva; saúde é universal; assistência independe de contribuição. Fonte nova (residual) exige lei complementar, não cumulatividade e fato gerador e base diferentes dos já previstos (art. 195, §4º, com o art. 154, I). Contribuições respeitam só a anterioridade de 90 dias (§6º). Nenhum benefício sem fonte de custeio (§5º).",
      enunciado: "Uma lei ordinária federal, de iniciativa de um deputado, criou nova contribuição para a seguridade social sobre a movimentação de criptoativos, cobrada a partir da data da publicação. Contribuintes questionam a norma. Explique: a) o conceito de seguridade social e suas áreas; b) três princípios constitucionais da seguridade; c) os requisitos para criar contribuição residual e se essa lei é válida.",
      espelho: [
        ["Conceito integrado: saúde, previdência e assistência social (art. 194)", 5],
        ["Três princípios do art. 194, parágrafo único, corretamente explicados", 6],
        ["Contribuição residual exige lei complementar, não cumulatividade e fato gerador e base novos (art. 195, §4º); lei ordinária é inválida", 8],
        ["Anterioridade de 90 dias (art. 195, §6º): a cobrança imediata também é inválida", 5],
      ],
    },
    {
      area: "Tributário", titulo: "Garantias e privilégios do crédito",
      base: "CTN arts. 183 a 193; Lei 11.101/2005 art. 83",
      regras: "Respondem pelo crédito tributário todos os bens do devedor, salvo os absolutamente impenhoráveis (art. 184). Presume-se fraudulenta a alienação de bens depois da inscrição em dívida ativa, se não sobrarem bens suficientes (art. 185). Na falência, o crédito tributário não prefere aos extraconcursais, às restituições nem aos créditos com garantia real, no limite do bem; os trabalhistas, até 150 salários mínimos, vêm antes (art. 186). A cobrança judicial não se sujeita a concurso de credores (art. 187).",
      excecoes: "Na falência, as multas tributárias ficam depois dos quirografários (Lei 11.101, art. 83, VII). O juiz pode decretar a indisponibilidade de bens (art. 185-A). A fraude do art. 185 não exige prova de má-fé do comprador (entendimento do STJ).",
      enunciado: "A Delta Ltda. teve a falência decretada. Entre seus credores estão: empregados com salários atrasados, um banco com hipoteca sobre o galpão, a União (tributos e multas tributárias) e fornecedores sem garantia. Antes da falência, depois de o débito ter sido inscrito em dívida ativa, a Delta vendeu um caminhão sem reservar bens suficientes. Explique: a) a ordem de pagamento desses créditos na falência; b) o tratamento das multas tributárias; c) a situação da venda do caminhão.",
      espelho: [
        ["Ordem: trabalhistas (até 150 salários mínimos), garantia real até o limite do bem e depois o crédito tributário (art. 186 do CTN e art. 83 da Lei 11.101)", 8],
        ["Multas tributárias ficam abaixo dos quirografários (art. 83, VII)", 5],
        ["Fornecedores sem garantia são quirografários: recebem depois do crédito tributário", 4],
        ["Venda após a inscrição em dívida ativa sem reserva de bens: fraude presumida (art. 185)", 7],
      ],
    },
    {
      area: "Tributário e Previdenciário", titulo: "Entidades beneficentes",
      base: "CF art. 195, §7º; LC 187/2021; CF art. 150, VI, c; CTN art. 14",
      regras: "Entidades beneficentes de assistência social (saúde, educação ou assistência) que cumprem os requisitos de lei complementar são imunes às contribuições para a seguridade social (art. 195, §7º, que fala em 'isenção', mas é imunidade). A LC 187/2021 traz os requisitos e a certificação (CEBAS). Para impostos, vale o art. 150, VI, c, com os requisitos do art. 14 do CTN.",
      excecoes: "A imunidade não dispensa a entidade de descontar e recolher a contribuição dos seus empregados, que é do segurado. Os requisitos precisam estar em lei complementar (STF, RE 566.622). Se a entidade descumpre os requisitos, perde o benefício e passa a dever as contribuições.",
      enunciado: "O Hospital Beneficente Alfa, sem fins lucrativos e certificado como entidade beneficente (CEBAS), contrata médicos como empregados. A fiscalização exigiu a cota patronal previdenciária e a Cofins, e a entidade deixou de descontar a contribuição dos seus empregados por entender que tudo era imune. Analise: a) a natureza do benefício do art. 195, §7º, da CF; b) os tributos cobrados; c) a conduta quanto à contribuição dos empregados; d) o tipo de lei exigido para os requisitos.",
      espelho: [
        ["Art. 195, §7º: é imunidade (o texto diz 'isenção') das contribuições de seguridade para entidades beneficentes", 7],
        ["Cota patronal e Cofins são indevidas se cumpridos os requisitos da LC 187/2021 (CEBAS)", 6],
        ["A contribuição do empregado continua devida: a entidade deve descontar e recolher", 6],
        ["Os requisitos exigem lei complementar (RE 566.622; LC 187/2021)", 5],
      ],
    },
  ];
  const LEITURAS = [
    (x) => `Conceito e base legal: leia ${x.base}.`,
    (x) => `Regras principais. ${x.regras}`,
    (x) => `Exceções e o que a FGV cobra. ${x.excecoes}`,
    () => "Esqueleto da resposta: escreva em tópicos 1) conceito e base legal; 2) regras aplicadas ao caso; 3) a exceção; 4) conclusão respondendo cada item.",
    () => "Fixação: releia regras e exceções e escreva de memória um resumo de 5 linhas. Domingo é a escrita, como na prova.",
  ];
  const DIA_LEITURA = ["seg · conceito", "ter · regras", "qua · exceções", "qui · esqueleto", "sex · fixação"];

  window.RECEITA = {
    versao: 1,
    dataProva: "2027-03-21",
    inicioDisc: "2026-12-21",
    divisao: { comum: 50, ba: 15, receita: 35 },
    minutosDia: [180, 180, 180, 180, 180, 180, 300], // dom..sáb
    sessaoMin: 45,
    leituraMin: 15,
    discMin: 50,
    MATERIAS, EXTRAS, REGRAS, GRUPOS, PESOS, TEMAS, LEITURAS, DIA_LEITURA,
  };
})();
