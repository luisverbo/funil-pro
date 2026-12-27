# CLAUDE.md — FunilPro SaaS
> Leia este arquivo no início de CADA sessão antes de escrever qualquer código.
> Ao final de cada sessão, atualize a seção "Status atual" e commite no GitHub.

---

## 📌 Instrução permanente
Ao final de cada sessão de trabalho:
1. Atualize a seção "Status atual" com o que foi feito
2. Atualize a seção "Próximos passos" com o que falta
3. Commite este arquivo no GitHub com mensagem: `docs: atualiza CLAUDE.md`

---

## 🎯 O que é este projeto

**FunilPro** — SaaS de funis de vendas visual com rastreamento completo de ROI.

- **Dono:** Luís Carlos da Silva (LC Marketing Digital)
- **Uso:** próprio + venda para outros empreendedores brasileiros
- **Modelo:** multi-tenant (cada cliente tem seu próprio espaço isolado)
- **Público-alvo:** infoprodutores, gestores de tráfego, donos de negócio digital

### O que o sistema faz
Builder visual de funis estilo fluxograma (drag-and-drop com React Flow). O usuário arrasta blocos, conecta com linhas e define condições em cada saída. Ex: "se o lead não abriu a mensagem → aguardar 2 dias → enviar follow-up". Rastreia o lead desde o clique no anúncio até a compra final, com métricas completas de ROI por anúncio.

---

## 🏗️ Arquitetura do sistema

### Stack técnica
```
Frontend:     Next.js 14 + TypeScript + Tailwind + Shadcn/ui
Banco:        Supabase (PostgreSQL + Auth + Realtime + Storage)
Filas:        Redis + BullMQ (execução dos funis em background)
WhatsApp:     Evolution API (Baileys) — multi-instância por tenant
E-mail:       Resend (transacional)
Builder:      React Flow (canvas drag-and-drop)
Infra:        VPS Hostinger 4GB RAM / 1 vCPU / 50GB NVMe
Reverse proxy: Caddy (SSL automático + domínios custom)
Containers:   Docker + Docker Compose
Deploy:       GitHub Actions → VPS via SSH
```

### Serviços externos
```
Meta Marketing API:   puxa ad_spend por campaign/ad_id (cron diário)
Hotmart webhook:      recebe eventos de compra/reembolso
Kiwify webhook:       recebe eventos de compra/reembolso
Eduzz webhook:        recebe eventos de compra/reembolso
Yampi webhook:        recebe eventos de pedido/abandono
Pixel Meta:           disparado nas páginas e eventos do funil
```

---

## 📦 Módulos do sistema

### FASE 1 — construção agora

| Módulo | Descrição | Status |
|--------|-----------|--------|
| Auth + multi-tenant | Login, registro, isolamento por tenant | ✅ concluído |
| Builder de funis | Canvas React Flow, blocos, conexões, condições | ✅ concluído |
| Motor de execução | BullMQ processa blocos em fila, dispara ações | ✅ concluído |
| WhatsApp | Evolution API, instâncias por tenant, envio/recebimento | ✅ concluído |
| E-mail | Resend, sequências, broadcasts | 🔴 não iniciado |
| Rastreamento UTM | Captura parâmetros na entrada, grava lead_source | ✅ concluído |
| Integração Meta API | Puxa ad_spend, calcula CPL e ROAS | 🔴 não iniciado |
| Webhooks pagamento | Hotmart, Kiwify, Eduzz, Yampi | ✅ concluído |
| Painel de métricas | CPL, ROAS, drop-off por etapa, timeline do lead | ✅ concluído |
| Templates de funil | Exportar/importar JSON, marketplace | 🔴 não iniciado |
| Planos + billing | Starter/Pro/Scale + add-ons, Asaas ou Stripe | 🔴 não iniciado |

### FASE 2 — após core pronto

| Módulo | Descrição |
|--------|----------|
| Editor de páginas | VSL com botão temporizado, carta de vendas, upsell, rastreamento de clique e tempo assistido |
| Formulário interativo | Estilo Typeform, respostas alimentam condições do funil |
| Agente de IA por funil | ✅ Etapa 15 concluída — módulo Agentes IA treináveis (só Scale) |

---

## 💳 Modelo de negócio

### Planos

| Plano | Preço | Instâncias WA | E-mails/mês | Diferenciais |
|-------|-------|----------------|-------------|-------------- |
| Starter | R$ 97/mês | 1 | 1.000 | Funis ilimitados, WA + email, métricas básicas |
| Pro | R$ 197/mês | 1 | 10.000 | + ROI Meta, + 1 add-on incluso (formulário OU páginas), templates |
| Scale | R$ 397/mês | 3 | 50.000 | + tudo incluso, + agente IA opcional por funil |

### Add-ons avulsos (disponíveis em qualquer plano)
- Instância WA adicional: **R$ 60/mês** por instância
- Formulário interativo: **R$ 79/mês**
- Editor de páginas: **R$ 79/mês**

### Regras de negócio importantes
- Agente IA: exclusivo Scale, opcional por funil, desativado por padrão
- Agente só pode ser ativado com funil já publicado
- Templates: disponível a partir do Pro (exportar/importar/marketplace)
- Instâncias WA: cada funil pode usar uma instância diferente
- Add-ons podem ser comprados em qualquer plano sem upgrade

---

## 🗄️ Schema do banco de dados (Supabase)

### Tabelas principais

```sql
-- TENANTS (clientes do SaaS)
tenants
  id uuid PK
  name text
  slug text UNIQUE              -- subdomínio: slug.funil.pro
  custom_domain text            -- domínio próprio do cliente
  plan text                     -- starter | pro | scale
  plan_expires_at timestamptz
  meta_access_token text        -- token API Meta
  meta_ad_account_id text
  resend_api_key text           -- chave Resend do tenant
  email_quota_used int DEFAULT 0
  email_quota_limit int DEFAULT 1000
  created_at timestamptz DEFAULT now()

-- ADDONS contratados por tenant
tenant_addons
  id uuid PK
  tenant_id uuid FK tenants
  addon_type text               -- whatsapp_instance | form | pages
  status text                   -- active | cancelled
  price_cents int
  created_at timestamptz

-- INSTÂNCIAS WHATSAPP
whatsapp_instances
  id uuid PK
  tenant_id uuid FK tenants
  instance_name text            -- nome na Evolution API
  phone_number text
  status text                   -- connected | disconnected | connecting
  is_addon boolean DEFAULT false
  created_at timestamptz

-- FUNIS
funnels
  id uuid PK
  tenant_id uuid FK tenants
  name text
  description text
  status text                   -- draft | published | paused
  whatsapp_instance_id uuid FK whatsapp_instances
  agent_enabled boolean DEFAULT false   -- agente IA opcional (só Scale)
  agent_prompt text             -- prompt base do agente
  utm_source text               -- fonte padrão para links gerados
  created_at timestamptz
  published_at timestamptz

-- BLOCOS DO FUNIL (nodes do React Flow)
funnel_blocks
  id uuid PK
  funnel_id uuid FK funnels
  block_type text               -- message | condition | delay | tag | sale | form* | page*
  label text
  config jsonb                  -- configurações específicas do tipo
  position_x float
  position_y float
  created_at timestamptz

-- CONEXÕES ENTRE BLOCOS (edges do React Flow)
funnel_edges
  id uuid PK
  funnel_id uuid FK funnels
  source_block_id uuid FK funnel_blocks
  target_block_id uuid FK funnel_blocks
  condition text                -- opened | not_opened | clicked | not_clicked | replied | purchased | yes | no | default
  condition_value text          -- valor da condição quando necessário
  created_at timestamptz

-- TEMPLATES DE FUNIL
funnel_templates
  id uuid PK
  tenant_id uuid FK tenants     -- null = template oficial da plataforma
  name text
  description text
  category text                 -- emagrecimento | lançamento | mentoria | produto_físico...
  funnel_json jsonb             -- export completo do funil (blocos + edges + config)
  is_public boolean DEFAULT false
  price_cents int DEFAULT 0     -- 0 = gratuito
  downloads_count int DEFAULT 0
  created_at timestamptz

-- LEADS
leads
  id uuid PK
  tenant_id uuid FK tenants
  funnel_id uuid FK funnels
  name text
  phone text
  email text
  status text                   -- active | converted | unsubscribed | lost
  current_block_id uuid FK funnel_blocks
  agent_active boolean DEFAULT false
  agent_last_at timestamptz
  funnel_paused_at timestamptz  -- quando agente assumiu
  funnel_resume_block_id uuid   -- bloco onde retomar após agente
  tags text[]
  metadata jsonb                -- dados extras coletados no funil
  created_at timestamptz

-- ORIGEM DO LEAD (imutável — nunca muda após criação)
lead_sources
  id uuid PK
  lead_id uuid FK leads
  utm_source text               -- meta | google | organic
  utm_campaign text
  utm_campaign_id text          -- ID real da campanha Meta
  utm_adset_id text
  utm_ad_id text                -- ID real do anúncio Meta
  utm_content text
  referrer_url text
  landing_url text
  created_at timestamptz

-- EVENTOS DO LEAD (timeline completa)
lead_events
  id uuid PK
  tenant_id uuid FK tenants
  lead_id uuid FK leads
  funnel_id uuid FK funnels
  block_id uuid FK funnel_blocks
  event_type text               -- clicked_ad | entered_funnel | message_sent | message_opened |
                                --   message_clicked | replied | purchased | agent_activated |
                                --   agent_deactivated | page_viewed | page_button_clicked |
                                --   unsubscribed | funnel_completed | quiz_completed
  event_data jsonb              -- dados extras do evento
  platform text                 -- hotmart | kiwify | eduzz | yampi | internal
  revenue_cents int             -- receita gerada neste evento (se compra)
  product_name text
  created_at timestamptz

-- MÉTRICAS DE ANÚNCIO (sincronizadas da API Meta)
ad_metrics
  id uuid PK
  tenant_id uuid FK tenants
  ad_id text                    -- ID do anúncio no Meta
  campaign_id text
  adset_id text
  ad_name text
  campaign_name text
  spend_cents int               -- gasto em centavos
  impressions int
  clicks int
  leads_count int               -- calculado pelo sistema
  revenue_cents int             -- calculado pelo sistema
  cpl_cents int                 -- custo por lead
  roas float                    -- retorno sobre gasto
  date date                     -- dia da métrica
  synced_at timestamptz

-- PÁGINAS (Fase 2)
pages
  id uuid PK
  tenant_id uuid FK tenants
  funnel_id uuid FK funnels
  title text
  slug text
  page_type text                -- capture | vsl | delivery | thankyou | sales | interactive
  craft_json jsonb              -- conteúdo do builder Craft.js
  meta_title text
  meta_description text
  og_image_url text
  views_count int DEFAULT 0
  clicks_count int DEFAULT 0
  conversions_count int DEFAULT 0
  published boolean DEFAULT false
  created_at timestamptz

-- PERGUNTAS DO QUIZ INTERATIVO
interactive_questions
  id uuid PK
  page_id uuid FK pages
  tenant_id uuid FK tenants
  order_index int
  question_type text            -- single_choice | multi_choice | text_short | text_long |
                                --   scale | email | phone | final_capture | result
  question_text text
  subtitle text
  options jsonb                 -- [{id, label, emoji, next_question_id}]
  required boolean DEFAULT true
  next_question_id uuid         -- para tipos lineares (não-choice)
  config jsonb                  -- {is_result, result_profile, result_text, cta_text, cta_url,
                                --  funnel_id, bg_color, scale_min, scale_max}
  pos_x float
  pos_y float
  created_at timestamptz

-- RESPOSTAS DO QUIZ
interactive_responses
  id uuid PK
  page_id uuid FK pages
  lead_id uuid FK leads
  tenant_id uuid FK tenants
  answers jsonb                 -- {question_id: answer_value}
  result_profile text
  completed boolean DEFAULT false
  completed_at timestamptz
  created_at timestamptz
```

---

## 🔄 Fluxo de execução do funil

```
1. Lead clica no anúncio Meta
   → UTMs capturados na URL
   → lead criado no banco
   → lead_source gravado (imutável)
   → primeiro bloco enfileirado no BullMQ

2. BullMQ processa bloco
   → tipo 'message': envia WA ou email via Evolution API / Resend
   → tipo 'condition': avalia evento do lead, escolhe próximo bloco
   → tipo 'delay': agenda próximo bloco para X horas/dias
   → tipo 'tag': adiciona tag ao lead
   → tipo 'sale': envia link de pagamento

3. Lead responde mensagem WA
   → webhook Evolution API dispara
   → classificador verifica se é palavra-chave do funil
   → se sim: processa como condição normal
   → se não (pergunta livre) e agente ativo: ativa agente IA
   → agente responde, detecta intenção de compra, devolve controle

4. Lead compra em plataforma externa
   → webhook Hotmart/Kiwify/Eduzz/Yampi chega
   → sistema identifica lead por email/telefone
   → grava evento 'purchased' com valor e produto
   → atribui receita ao ad_id de origem
   → funil avança para próxima etapa automaticamente

5. Cron job diário (API Meta)
   → puxa ad_spend por ad_id
   → atualiza tabela ad_metrics
   → recalcula CPL e ROAS

6. Lead completa quiz interativo
   → respostas salvas em interactive_responses
   → lead criado/atualizado com dados capturados
   → evento 'quiz_completed' gravado em lead_events
   → funil ativado baseado no result_profile configurado
```

---

## 📡 Webhooks recebidos

| Plataforma | URL | Evento principal |
|------------|-----|------------------|
| Evolution API | `/api/webhooks/evolution/:instanceId` | mensagem recebida |
| Hotmart | `/api/webhooks/hotmart/:tenantId` | compra aprovada |
| Kiwify | `/api/webhooks/kiwify/:tenantId` | compra aprovada |
| Eduzz | `/api/webhooks/eduzz/:tenantId` | compra aprovada |
| Yampi | `/api/webhooks/yampi/:tenantId` | pedido aprovado |

---

## 🔐 Multi-tenancy

- Cada tenant tem `tenant_id` em todas as tabelas
- Row Level Security (RLS) no Supabase ativado em todas as tabelas
- Política: usuário só acessa dados do próprio tenant
- Subdomínio: `{slug}.funil.pro` gerenciado pelo Caddy
- Domínio custom: cliente aponta CNAME para o VPS, Caddy emite SSL automático

---

## 🚀 Ordem de implementação recomendada

```
Etapa 1:  Schema do banco + migrations Supabase
Etapa 2:  Auth + multi-tenant (login, registro, isolamento RLS)
Etapa 3:  Builder visual (React Flow + blocos + salvar no banco)
Etapa 4:  Motor de execução (BullMQ + processamento de blocos)
Etapa 5:  Integração WhatsApp (Evolution API + envio + webhook recebimento)
Etapa 6:  Integração e-mail (Resend + sequências)
Etapa 7:  Rastreamento UTM + lead_source
Etapa 8:  Webhooks de pagamento (Hotmart, Kiwify, Eduzz, Yampi)
Etapa 9:  Integração API Meta (ad_spend + métricas)
Etapa 10: Painel de métricas (CPL, ROAS, drop-off, timeline)
Etapa 11: Templates + marketplace
Etapa 12: Planos + billing (Asaas)
--- FASE 2 ---
Etapa 13: Editor de páginas (VSL + botão temporizado)
Etapa 14: Formulário interativo (Quiz estilo Typeform) ✅
Etapa 15: Agente de IA por funil
```

---

## 📁 Estrutura de pastas do projeto

```
funil-pro/
├── CLAUDE.md                    ← este arquivo
├── .env.local                   ← variáveis de ambiente (não commitar)
├── .env.example                 ← template de variáveis
├── docker-compose.yml           ← Redis + Evolution API
├── Caddyfile                    ← configuração reverse proxy
│
├── src/
│   ├── app/                     ← Next.js App Router
│   │   ├── (auth)/              ← páginas de login/registro
│   │   ├── (dashboard)/         ← painel do cliente
│   │   │   ├── funnels/         ← listagem e builder de funis
│   │   │   ├── leads/           ← CRM de leads
│   │   │   ├── metrics/         ← painel de métricas
│   │   │   ├── integrations/    ← configurar WA, email, plataformas
│   │   │   ├── pages/           ← lista de páginas + quiz editor
│   │   │   │   └── [id]/quiz-editor/ ← editor React Flow do quiz
│   │   │   └── settings/        ← plano, add-ons, domínio
│   │   └── api/
│   │       ├── webhooks/        ← endpoints de webhook
│   │       ├── funnels/         ← CRUD de funis
│   │       ├── leads/           ← CRUD de leads
│   │       ├── metrics/         ← endpoints de métricas
│   │       └── quiz/[pageId]/submit/ ← submissão pública do quiz
│   │
│   ├── components/
│   │   ├── builder/             ← React Flow + nodes customizados
│   │   ├── metrics/             ← gráficos e dashboards
│   │   ├── quiz/                ← quiz-editor-client.tsx
│   │   └── ui/                  ← Shadcn/ui components
│   │
│   ├── lib/
│   │   ├── supabase/            ← client e server Supabase
│   │   ├── evolution/           ← cliente Evolution API
│   │   ├── resend/              ← cliente Resend
│   │   ├── meta/                ← cliente API Meta
│   │   ├── queue/               ← BullMQ workers e jobs
│   │   └── webhooks/            ← parsers de webhook por plataforma
│   │
│   └── types/                   ← TypeScript types globais
│
└── supabase/
    └── migrations/              ← arquivos SQL de migration
```

---

## ⚙️ Variáveis de ambiente necessárias

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Redis
REDIS_URL=redis://localhost:6379

# Evolution API
EVOLUTION_API_URL=http://localhost:8080
EVOLUTION_API_KEY=

# Resend
RESEND_API_KEY=

# Meta
META_APP_ID=
META_APP_SECRET=

# App
NEXT_PUBLIC_APP_URL=https://app.funil.pro
APP_SECRET=
```

---

## 🐛 Status atual

**Ponte do Alfred (2026-12-27)** — SQL `20261227000000_estudio_ia_alfred.sql` (colar no Supabase Studio):
- `estudio_contatos.atendente` (ana | alfred | humano) anda junto com `modo` por
  gatilho no banco: Alfred/humano = modo `humano` fixo, então a Ana e as retomadas calam
- Webhook copia a mensagem da cliente em `alfred_inbox`; o Alfred escreve em
  `alfred_outbox` (REST, service role) e `/api/cron/alfred-outbox` envia (pg_cron, 1 min)
- Avisos automáticos (pagamento, atraso) viram recado na inbox do Alfred; as fotos do pedido seguem saindo

**Última atualização:** 2026-09-29 — Aba Tráfego: conectar conta pela lista + Mesa de estrategistas

**O que foi feito (2026-09-29):**
- **Causa raiz da aba Tráfego vazia**: `ad_accounts.external_id` estava salvo
  como o e-mail do dono e o token vencido desde 25/08 (0 entidades/insights)
- **Conectar sem digitar ID** (`src/lib/meta/conectar.ts`,
  `src/app/actions/trafego-conexao.ts`, despachante `/api/trafego` +
  `src/lib/trafego/client.ts`): cola só o token → `/me/adaccounts` → marca as
  contas; só conecta ID que o próprio token enxerga; apaga conexão com ID
  inválido; troca por token de 60 dias se `meta_app_id/meta_app_secret` no
  Admin; "Ler agora" sincroniza na hora. `saveMetaConfig` recusa ID não numérico
- **Mesa de estrategistas** (`src/lib/trafego/mesa.ts` puro +
  `mesa-loader.ts`): Performance (pausar/reduzir: sem resultado, custo por
  resultado ≥2× mediana do mesmo tipo, ROAS<1), Escala (≤0,7× mediana com 3+
  resultados ou ROAS≥3, passo +20%), Orçamento (mover verba perdedores →
  vencedor, estimativa marcada), Criativo (CTR, frequência, CPM), Risco (token
  vencido/vencendo, rastreamento, reprovado, entrega parada, custo subindo,
  gasto acelerando, concentração). Resultado = compra > lead > conversa >
  cadastro pelas actions do pixel. Parecer do estrategista-chefe (IA) só no
  botão, proibido de inventar número (`mesa-parecer.ts`)
- **Painel profissional por conta** (PR #124): `painel-client.tsx` com seletor
  de conta (URL `?conta=&dias=&nivel=`), KPIs pelo resultado principal
  (custo por conversa/lead), CTR, CPM, ROAS só com venda (— em vez de 0.00x),
  gráfico diário gasto × resultados, Mesa com cartões por especialista + saúde,
  tabela ordenável com busca/status/orçamento. Causa raiz dos nomes como ID:
  `ad_entities` lido com limit(5000) → PostgREST corta em 1000; agora paginado.
  Texto com artigo certo ("A campanha")
- **Período livre + ações na Meta** (PR #125): `src/lib/trafego/periodo.ts`
  (hoje/ontem/7/14/30/mes/custom em Brasília, teto 92 dias, URL `?p=&de=&ate=`);
  `src/lib/meta/acoes.ts` (POST /{id} status ACTIVE|PAUSED e daily_budget,
  piso R$ 1 / teto 10×, exige `ads_management`); `executarAcao` resolve a
  conta pelo item no banco (cliente não manda token), espelha em ad_entities.
  Tela: Plano de ação numerado com botões Pausar/Ativar/+20%/−30%, sidebar
  Time (saúde, em risco, em vencedores, filtro por especialista, parecer),
  tabela com switch + ✎ orçamento (modal com atalhos e aviso >20%)
- Bateria: **976/976**
- **Pendência do dono**: gerar token com `ads_read` + `ads_management` e
  reconectar para as ações funcionarem

**2026-11-14 — Estúdio IA: encerrar conversa + robô do outro lado**
- Problema: empresa clica no anúncio, o atendente automático DELA responde a
  Ana e os dois robôs conversam gastando IA
- Botão **🚫 Encerrar** na conversa (`definirAtendimentoChat(id,'encerrar')`):
  Ana calada (humano fixo), sem push, sem IA; mensagens novas só registradas;
  "↩ Reabrir p/ Ana" desfaz. Selo "🚫 encerrada · robô" na lista
- `ana/robo.ts` (PURO, sem IA): aviso "mensagem automática", saudação de
  empresa + menu numerado, mesma resposta repetida, 2 respostas automáticas →
  `encerrarConversa` em `entrada.ts` ANTES da Ana; nunca em pago/entregue
- Migration `20261114000000_estudio_ia_encerrar.sql` (PENDENTE):
  `estudio_contatos.encerrada_em/encerrada_motivo` (sem ela vira Assumir fixo)
- Bateria: **1218/1218**

**2026-11-13 — Instagram: várias contas ("Conectar Instagram")**
- Migration `20261113000000_instagram_contas.sql` (PENDENTE no Studio):
  `instagram_contas` (token de 60 dias por conta, RLS sem política = só
  service role), `conteudos_instagram.instagram_conta_id`, platform_settings
  `ig_app_id` (colado em Admin → Configurações → Instagram)
- `src/lib/instagram/contas.ts` (puro: state assinado com IG_APP_SECRET 15 min,
  signed_request, URL de autorização com basic + content_publish),
  `contas-servidor.ts` (code → token curto → 60 dias → /me, renovação no cron)
- Rotas `/api/instagram/conectar` → `/api/instagram/callback`; exclusão de
  dados/desautorizar em `/api/webhooks/instagram-dados` (URL para a Meta)
- Conteúdos: cartão "Contas do Instagram" (+ Conectar, desconectar, usar nos
  posts sem conta) e "Publicar em" no post. Sem conta = token da plataforma
  (nada do que existia muda)
- Bateria: **1215/1215**. Pendente do dono: rodar o SQL, colar o ID do app,
  cadastrar `<origem>/api/instagram/callback` como URI de redirecionamento

**2026-11-12 — Quiz em MODO CONVERSA (chat estilo Typebot/WhatsApp)**
- Engenharia reversa do diagnostico.bilhon.com (HTML do dono): React+Vite na
  Cloudflare Pages, chat = Typebot embutido, respostas num Worker ("porta"),
  GTM/Stape + 2 Pixels (eventID) + OpenAI/Clickmax carregados após o load
- `QuizSettings.layout` 'paginas' (padrão) | 'conversa' + `QuizSettings.chat`
  (nome, avatar_url, status, velocidade, saudacao, texto_continuar,
  mostrar_horario). Editor: "Formato do quiz" na aba Geral com os campos
- `src/lib/quiz/motor.ts` (PURO): `calcularPontuacao`, `proximaPagina`,
  `validarBloco`, `contatoDaPagina`, `personalizar`, `passosDaPagina` (página →
  passos: falas antes de cada pergunta; opções = botões; campos = caixa de
  digitar; hero/button = botão de seguir; loading = espera; página só de
  resultado = sem "Continuar"), `falasDoBloco` (HTML limpo; blocos ricos viram
  cartão), `textoDaResposta`, `tempoDigitando`, `campoDaEntrada`
- `src/app/pg/[slug]/quiz-chat-renderer.tsx`: cabeçalho (avatar/nome/
  status/progresso), balões + "digitando…", botões/escala/múltipla/captura
  final/caixa de digitar, resultado em balões + CTA; mesmos endpoints
  (track/submit/webhook/enroll via `components/quiz/use-quiz-tracker.ts`),
  `capturarOrigem`. `pg/[slug]/page.tsx` escolhe pelo layout. Renderer de
  páginas intocado. Prévia conferida em 390 px (fluxo inteiro)
- Bateria: **1209/1209**

**2026-11-12 — Tema "Ensaio de Casal" (slug casal, 2 pessoas, 4 fotos)**
- Tema/poses já no banco (PC, ativo=false). Migration
  `20261112000000_estudio_ia_casal.sql` (PENDENTE no Studio): `estudio_pedidos`
  + pessoa2_nome/idade/cabelo, foto_rosto2_path/foto_corpo2_path,
  rosto2_origem/corpo2_origem; base de conhecimento (FAQ 7 e 9 reescritas,
  5 FAQs novas, regra "só 4 temas" desligada). Convenção: rosto/corpo =
  pessoa 1 (quem conversa), rosto2/corpo2 = pessoa 2 (`caminhosDaCliente`)
- Menu montado dos temas ATIVOS (`ordemDosTemas`: os 4 + casal = 5;
  `opcoesDoMenu`, `{opcoes}/{n}` em menu/menu_de_novo/lembrete_tema/
  outro_tema; sem lista = os 4). `temaDoTexto` entende "casal/eu e meu
  marido/nós dois" (`PEDE_CASAL`) SÓ se o casal estiver ativo; senão "em breve"
- `ana/casal.ts` (puro): `nomesDoCasal`, `donoDoTexto` ("minha"/"do João"/
  "a primeira é minha e a segunda dele"), `donoAutomatico` (só quando a outra
  pessoa está completa), `idadesDoCasal`, `faltaDoCasal`. `fotos.ts`:
  `FotoRecebida.pessoa` (1|2) e `extra` (os dois juntos), `escolherFotosCasal`,
  `resumoDasFotosCasal` (`Contexto.fotos.casal`)
- Máquina: etapa nova `casal_nomes` (pacote → nome do parceiro → fotos);
  `Dados.casal/pessoa2_*/tem_rosto2/tem_corpo2`; `oQueFaltaCasal` ("essa é de
  quem?" → lista do que falta das 4 → poses 01–30); prefs do casal =
  `casal_pref_roupas` → `casal_pref_idades` → `casal_pref_idade2` (sem
  maquiagem/decote); prévia do casal exige as 4; menor de idade (qualquer um)
  → humano. `explicarTema(tema, casal)` manda `a2_casal` (áudio ou texto)
- Executor: dono pela legenda/automático, foto com 2 pessoas = extra
  (`fotos_extras_paths`), resposta "é minha" atribui as pendentes
  (`fotosEntrada.atribuidas`), `aplicarEscolhaCasal` grava os 4 jpg,
  `ContextoIa.casal` no prompt (fatos do casal), `pedirFotoQueFalta` com nome
- Produção: `faltaParaFila(p, { casal })` pede as 4; `entrarNaFila` lê o
  sujeito do tema; API Gemini recusa casal (volta p/ site + aviso); upsell
  copia rosto2/corpo2; aviso "💑 Casal: A + B". Painel: 4 fotos + dados dos
  dois, botões rosto/corpo 1 e 2, selo "de quem?"/"OS DOIS". Mídias: A2 · Casal
- Bateria: **1206/1206**. Ativar o tema só depois do teste (Catálogo → Ativo)

**2026-11-11 — Comprovante fora da hora + devolver sem repetir**
- CAUSA: print do Pix era classificado `famosa_ou_print` → `recusada` → "só
  consigo com foto"; e comprovante só era conferido com `pagamento_enviado`.
  Agora `classificarFoto` tem `comprovante` (não é recusada, não entra nas
  fotos do ensaio); em QUALQUER etapa (antes de aguardando_pagamento):
  com pacote → `fechar_pedido` (se preciso) + `comprovante` (pago guardado,
  coleta segue); sem pacote → `guardar_comprovante` + `comprovante_sem_pacote`
  e confere ao escolher (`comprovante_pendente`); já pago → `comprovante_ja_pago`.
  PDF conta como comprovante (zip não)
- Devolver p/ Ana: NÃO manda mais a pergunta da etapa (repetia "decote?"
  depois da resposta do Luís). Só sincroniza (pedido na produção → etapa
  'pago'; entregue → 'entregue'; retomadas recomeçam) e responde só se a
  última msg for da cliente sem resposta
- Bateria: **1198/1198**

**2026-11-11 — Marca d'água da prévia mais suave**
- Diagonal branca 0,42 → 0,22 (traço mais fino, contorno 0,07, linhas mais
  espaçadas), faixa do rodapé 0,5 → 0,32. Obs.: a "PRÉVIA · Estúdio" com
  fonte que aparece junto NÃO é deste código (vem da imagem já marcada no PC)
- Bateria: **1198/1198**

**2026-11-11 — Luís cria pedido/prévia pela conversa + Ana retoma ao devolver**
- Painel da conversa: **🧾 Criar pedido / prévia** (`opcoesPedidoManualChat`,
  `criarPedidoManualChat` → `criarPedidoPeloLuis`): tema, pacote, poses,
  "já pagou"; usa as fotos recebidas (`aplicarEscolhaDeFotos`); prévia (1
  pose, só se ainda não fez) → fila; pacote pago → `marcarPago` manual + fila;
  não pago → `aguardando_pagamento` (Ana cobra/confere ao voltar)
- Devolver para a Ana → `retomarConversa`: última msg da cliente sem resposta
  → `rodarAna` com ela; senão a pergunta da etapa (`repetirPergunta`); fora da
  janela 24 h não manda. Antes a Ana só falava na próxima msg da cliente
- Bateria: **1198/1198**

**2026-11-11 — UM ajuste só e UMA foto de prévia**
- IA dizia "qualquer ajuste é só pedir" depois do ajuste feito. Prompt: 1
  ajuste SÓ, nunca oferecer 2º; prévia = 1 foto; `ContextoIa.ajusteUsado`
  (pedido com ajuste usado) → não oferece outro e sugere pacote novo.
  `ajustes_gratis` limitado a 1 (salvar e ler); prévia grava só a 1ª pose
- Bateria: **1197/1197**

**2026-11-11 — Prévia saía SEM marca d'água**
- CAUSA RAIZ: marca era `<text>` em SVG; na Vercel não há fontes → texto
  invisível. Agora `textoEmTracos` desenha as letras como traços (sem fonte);
  teste reprova `<text>` na marca
- Bateria: **1196/1196**

**2026-11-11 — Motor API do Gemini: "sem chave" de madrugada**
- CAUSA: motor trocado para API sem chave do Gemini salva → `gerarPorApi`
  falhava "sem chave" e voltava para o modo site. Agora `salvarProducaoConfig`
  recusa ligar a API sem chave; botão **🧪 Testar o Gemini (1 imagem)**
  (`testarGeminiEstudio`, usa a chave colada ou a salva, mostra a imagem ou o
  erro com dica: chave inválida / sem faturamento); `chamarImagem` tenta
  `gemini-3-pro-image` e, se "not found", `-preview`
- Bateria: **1196/1196**

**2026-11-11 — Painel do Estúdio: nome do anúncio, conjunto e campanha**
- Painel mostrava só "Anúncio <ID>": o nome vinha só da Graph com o token do
  WhatsApp (sem permissão de anúncios). `nomesDosAnuncios` (anuncios-servidor):
  cache `estudio_anuncios` → `ad_entities` da aba Tráfego (ad → adset →
  campaign) → Graph com o token de `ad_accounts`; achado grava no cache.
  Usado no Painel, em "De onde vem a venda" e no pedido (📁 campanha › 🎯 conjunto)
- Bateria: **1195/1195**

**2026-11-11 — Pix: recebedor com sobrenome abreviado no cadastro**
- `nomeConfere` só aceitava abreviação no COMPROVANTE; cadastro "Mary Ellen
  S M da Silva" × comprovante com nome inteiro reprovava → Luís aprovava à
  mão. Agora abreviação dos dois lados (em ordem; só o 1º nome não basta)
- Bateria: **1194/1194**

**2026-11-11 — Produção só depois das preferências (pagou no meio da conversa)**
- Problema: cliente pagou antes de responder maquiagem/decote/acessórios →
  `marcarPago` → `entrarNaFila` (fotos+poses+idade ok) → fila + aviso ao
  Luís enquanto a Ana ainda perguntava
- `entrarNaFila(admin, id, { forcar, semIdade })`: sem `forcar`, pacote com
  conversa em `fotos_poses`/`idade_prefs` (modo ana) NÃO entra (fica pago).
  `forcar`: ação `fila` da Ana (conversa terminou), botão manual do Luís,
  tempo das preferências esgotado
- `preferenciasVencidas` (puro, `MIN_PREFERENCIAS_PAGO` = 10 min): pagou e
  não respondeu → completa só o que faltou (maquiagem natural, decote
  discreto, cores/acessórios a critério; marcado "padrão: cliente não
  respondeu"); `fecharPreferenciasVencidas` no cron estudio-cobrancas (antes
  das retomadas) → `prefs_padrao` à cliente + fila (`semIdade`: sem idade sai
  sem número); `faltaParaFila(p, { semIdade })`
- Bateria: **1194/1194**

**2026-11-11 — Estúdio no celular: página não "encolhe" mais**
- CAUSA RAIZ: grades `grid` sem `grid-cols-*` no mobile → coluna implícita
  `auto` cresce até o conteúdo (linha longa de aviso com `truncate` vira
  largura mínima) → página 4× mais larga e o celular dava zoom out. Todas as
  grades do estudio-ia ganharam `grid-cols-1`; contêiner do Estúdio com
  `min-w-0 overflow-x-clip` (proteção) e sem padding duplo no celular
- Avisos no celular: mensagem na linha de baixo (até 2 linhas)
- Conferido em 390 px: painel, supervisor, pedidos, atendente, mídias,
  config, conversas, catálogo = largura 390

**2026-11-11 — Risquinhos mais grossos**
- `src/components/risquinhos.tsx`: ✓/✓✓ desenhados em SVG (traço 2,4,
  dois vês separados), cinza #64748b / azul #0ea5e9, ⚠ e 🕓; no balão
  colorido do inbox vão numa pílula branca (azul visível no verde/roxo);
  legenda no hover. Usado no chat do Estúdio e no inbox /whatsapp

**2026-11-11 — A Ana conhece cada foto do catálogo (idade na pose)**
- Problema: prévia de pose com a idade na cena (ex.: Aniversário 01, bolo com
  a idade) ia para a fila sem idade → saía só com vela
- `poseLevaIdade(cena)` (catalogo.ts; palavra inteira, "cidade" não conta):
  no catálogo real = Aniversário 01, 02, 04, 05, 06, 07
- Prévia: antes de fechar, pose com idade e sem `d.idade` → `previa_pede_idade`
  ("quantos anos está fazendo? ou SEM = só velas"); resposta lida ANTES dos
  números de pose (35 não vira pose); "sem" → `sem_numero` + preferência
  "SEM número da idade na cena"; <18 → recusa
- Pacote: `pref_idade` vira `pref_idade_numero` ("a pose 01 leva o número da
  sua idade") quando alguma pose escolhida mostra a idade
- IA: `ContextoIa.poses` = cena de cada pose do tema (+ marca "[leva o NÚMERO
  da idade]") no prompt — descreve, orienta e sugere
- Bateria: **1193/1193**

**2026-11-10 — Estúdio IA: Espanha (teste)**
- Migration `20261110000000_estudio_ia_espanha.sql` (PENDENTE no Studio):
  5 linhas `estudio_precos` pais='ES' EUR com o valor FINAL (IVA 4% somado
  pela Hotmart): 2/3/5/10/15 = 8,22/10,30/15,50/22,78/31,10 €, link
  `https://pay.hotmart.com/M108178486V?off=<oferta>`; `hotmart_produto_id`
  = '8794754,8801266'
- `IdiomaAna` ganhou 'es-ES' (variação do 'es': `texto()` cai no es quando
  não há es-ES; tela/sobrescrita es-ES → padrão es-ES → tela es → padrão es).
  `ES_ES` em textos.ts: tú (nunca voseo), "retoque", "en menos de 1 hora",
  euro + IVA incluido; teste varre TODAS as chaves contra voseo
- `tabelaDePrecos`: EUR → "(IVA incluido)"; prompt da IA com instrução
  es-ES; catálogo/PDF usam o 'es' (`codigoDoIdioma`); áudio es-ES cai no es;
  detecção de "es" na 1ª mensagem/"en español" não rebaixa es-ES
- Hotmart: `produtosAceitos` (config com vírgula + 8794754 + 8801266),
  `valorPagoNaMoeda` (pago com IVA na moeda do pacote vale; senão oferta) na
  conferência e no `valor_pago_cents`; salvar o cartão Hotmart preserva a lista
- Prévia: `mensagensDaRetomada(..., { semPrevia: pais==='ES' })` — sem oferta
  nas retomadas; `pedePrevia` ("vista previa", "muestra", "prévia") = aceite
  em qualquer país
- Bateria: **1188/1188**

**2026-11-09 — Ajuste depois da entrega não era registrado**
- Causas: `AJUSTE` só pegava ajustar/mudar/trocar/refazer/corrigir → "arrumar",
  "melhorar", "retocar", "o cabelo ficou estranho", "no se parece a mí" iam
  para a IA (respondia, não registrava); e só aceitava o NÚMERO da pose —
  "foto 2"/"a segunda" ficava pedindo o número
- Agora: `AJUSTE` amplo (pt/es/en, partes do rosto/corpo/roupa/fundo),
  `ELOGIO` sem "mas/não" não é ajuste, `fotosCitadas` (nº da pose → posição
  "foto 2"/ordinal/"última"/"todas"/única foto), foto com legenda conta como
  texto. Registrar = status 'ajuste' (aba Pedidos) + aviso "🔁 Ajuste grátis"
- Bateria: **1179/1179**

**2026-11-09 — Prévia ia para a fila sem a pose + aviso dizia "pago"**
- CAUSA RAIZ (bug do 05/11): `seguirColeta` da prévia restaurava
  `d.poses = poses_antes_previa` ANTES do executor rodar `atualizar_pedido`
  → pedido da prévia gravado sem a pose → "falta: poses". Agora a ação leva
  as poses fixas (`atualizar_pedido.poses`)
- Prévia sem pose na fila → `pedirFotoQueFalta` pede a POSE à cliente
  (`previa_pede_pose`, abre `previa_fotos` no mesmo pedido) em vez de avisar
- Aviso de falta diz "✨ PRÉVIA grátis de X (não é pedido pago)" ou
  "💰 Pedido PAGO de X" + nome + id
- Bateria: **1178/1178**

**2026-11-09 — Estúdio IA: 1ª rodada do Supervisor aplicada**
- (1, 2, 7 já estavam corrigidos: nome do anúncio, Pix fora do BR, pagamento
  antes das fotos — as conversas revisadas eram de antes)
- nº 3: IA que termina com pergunta não recebe o lembrete da etapa logo atrás
  (`iaPerguntou` + `LEMBRETES_DA_IA`)
- nº 4/8: depois do tema só A2 + catálogo + tabela (A3/A4 fora do automático)
- nº 5: `retomadas` (nunca a mesma 2×; repetida → `rmk_duvida`, que só sai 1×;
  zera quando a cliente responde)
- nº 6: prévia na fila → sem tabela depois de `previa_na_fila` e sem retomada
  (`aguardando_previa`, zerado na entrega da prévia)
- nº 9: `consultaAlguem` ("voy a hablar con mi hija") → `pausa_ok` + 1
  retomada suave (`rmk_suave`) ~20 h depois, sem prévia, e encerra
- nº 10: perfis de loja/flores/tienda não viram nome
- Bateria: **1177/1177**

**2026-11-08 — Estúdio IA: Supervisor da Ana**
- Migration `20261108000000_estudio_ia_supervisor.sql` (PENDENTE no Studio):
  `estudio_contatos.revisado_ate`, `estudio_revisoes` (nota, resumo, parou_em,
  venda, custo), `estudio_achados` (gravidade, tipo, trecho, problema,
  deveria, correcao {destino regra|faq|nao_dizer|codigo}, status), pg_cron
  'estudio-supervisor' no minuto 17 de cada hora → `/api/cron/estudio-supervisor`
- `src/lib/estudio/supervisor.ts` (puro): `precisaRevisar` (msg nova, parada
  ≥20 min, ≤3 dias), `transcricao`, `promptSupervisor` (nunca sugerir mentir),
  `SCHEMA_SUPERVISOR`, `lerAnalise`, `linhaDaBase`, `textoParaClaude`
- `supervisor-servidor.ts::revisarConversas` (Sonnet 5.5, effort medium,
  orçamento 4 min, custo em estudio_ia_uso 'supervisor'); revisão nova troca
  os achados 'novo' da anterior
- Subaba **Supervisor**: nota média, vendeu/perdeu, problemas por gravidade
  com trecho + "deveria", **Aplicar** (edita e grava na Base de
  conhecimento), Ignorar, Revisar agora, "Levar para o Claude Code" (copiar)
- Ana: fato "de onde somos" (100% on-line, nunca dizer que fica no país da
  cliente); prévia mandada à mão pela aba Conversas agora sai COM marca d'água
- Bateria: **1176/1176**

**2026-11-08 — Chat do estúdio: áudios tocam**
- CAUSA RAIZ do "play e pausa": polling de 3 s gerava link assinado NOVO a
  cada vez → src do <audio> mudava → player reiniciava. Agora `linksMidia`
  (ref) guarda o 1º link por mensagem por 8 min (assinado 10 min)
- Áudios da Ana (A1–A6) gravados com `media_path: catalogo:<path>` →
  `linkAssinado` devolve a URL pública → tocam no chat (antes só "🎙 Áudio")
- `preload="metadata"` + link "baixar áudio" (Safari antigo não toca OGG)

**2026-11-08 — Estúdio IA: fim do "ok" infinito**
- `semPerguntaPendente` vale também em nome/tema/pacote/fotos: "ok"/👍/
  figurinha → no máximo ❤️ (1/10 min), nunca repete a pergunta; com sim/não
  pendente (pacote a confirmar, prévia oferecida, pacote maior, preferências)
  "ok" = SIM; "ok, 3" escolhe o pacote
- `pausaPedida` ("depois te falo", "vou pensar", "luego te escribo") →
  `pausa_ok` UMA vez (3 h) + 1ª retomada só em 3 h (`adiar_retomada_min`)
- Lembretes (`LEMBRETES`) nunca saem iguais à última mensagem da Ana
- Bateria: **1166/1166**

**2026-11-07 — Risquinhos do WhatsApp (✓ / ✓✓ cinza / ✓✓ azul)**
- Áudio de voz ficava 🕓 para sempre: a Meta manda 'played' quando ouvem →
  `tick('played')` = ✓✓ azul
- Status nunca volta para trás (`statusQuePodeSubstituir`: sent → delivered
  → read → played; 'delivered' atrasado não apaga o azul; falha só antes de
  entregar) no webhook meta-wa (estúdio e inbox)
- Inbox `/whatsapp` mostrava ✓✓ em tudo: agora usa `tick()` (✓ enviado,
  ✓✓ cinza entregue, ✓✓ azul visto, ⚠ não entregue) com legenda no hover

**2026-11-07 — Estúdio IA: conversa do "Ok" (menos robô)**
- "Ok" virava NOME → `NAO_E_NOME` com ok/vale/dale/bueno/listo/buenos días…
- "dos"/"tres" no meio de frase longa pedia "Só pra confirmar…" → número por
  extenso solto só confirma em mensagem de até 4 palavras
- Foto antes da hora na etapa do pacote: lembrete CURTO (`pacote_de_novo`),
  não a tabela inteira de novo (`lembreteCurto`)
- Escolha do pacote: sem `catalogo_de_novo` quando `pede_poses` já traz o
  link; Hotmart na coleta com `hotmart_link_coleta` (diz para que é o link)
- "No entiendo"/"???"/"qqq" (`confusa`) → `explico_passo` + o passo atual
  (+ `explica_pagamento_hotmart|pix`), nunca "não entendi"
- IA bloqueada (valor/promoção/adiar) → 2ª tentativa no Sonnet com o motivo
  antes da `resposta_segura`
- Bateria: **1164/1164**

**2026-11-06 — Estúdio IA: prévia "faltando rosto" (conversa da Margarita)**
- CAUSA RAIZ: foto mandada ANTES do pedido da prévia existir nunca era
  copiada para ele (`fotos_escolher` só rodava quando a foto chegava) →
  `faltaParaFila` = "foto do rosto" → aviso ao Luís. Agora: aceite da prévia
  com fotos já guardadas roda `fotos_escolher`, e `seguirColeta` sempre roda
  `fotos_escolher` antes de fechar (prévia e pacote)
- Falta foto na fila → `pedirFotoQueFalta` (executor): a Ana pede à CLIENTE
  (`falta_foto_cliente`) e abre `previa_fotos`/`fotos_poses` no mesmo pedido;
  o aviso ao Luís só sai se não der (humano, sem contato)
- Foto antes da hora (nome/tema/pacote): `foto_cedo_ambas|rosto|corpo`
  (diz o que recebeu e que vai precisar do rosto); "Bueno/bien/perfecto/
  genial/of course" contam como sim
- IA: `pagamento` da cliente no prompt (Hotmart fora do Brasil) — ela
  respondia "pagas por Pix" para a Argentina
- Conversa da Andrea: prévia oferecida e a cliente MANDA A FOTO → era
  ignorado (tabela de novo). Agora a foto é o aceite: `previa_fotos` +
  `fotos_escolher` + pede a pose (ou a foto que falta)
- Bateria: **1162/1162**

**2026-11-05 — Estúdio IA: catálogo de novo na escolha + retomada pelo ponto da conversa**
- Escolheu o pacote → `catalogo_de_novo` (link) antes do Pix
- `mensagensDaRetomada` (puro): 1ª retomada por etapa (`rmk_tema`,
  `rmk_pacote` + link, `rmk_coleta` + link, `rmk_pagamento` com o valor;
  Hotmart: dúvida + link); 2ª = prévia (antes do Pix) ou `rmk_duvida`;
  3ª = `rmk_previa_final` se não fez prévia, senão `cobranca_3`.
  `aguardando_pagamento` agora tem 3 retomadas (10 min / 30 min / 3 h)
- Prévia aceita também DEPOIS do Pix: com as 2 fotos pede só 1 pose
  (`previa_pede_pose`), volta com as poses do pacote (`poses_antes_previa`)
  e o pedido do pacote (`pedido_antes_previa`)
- Visualização única: a Cloud API não envia (a prévia já sai com a marca
  "PRÉVIA · Studio Fotografico")
- **Análise das 42 conversas reais (CSV do dono)**: ~15 pararam na etapa
  `nome` — anúncio manda "¡Hola! Quiero más información", a Ana pedia o nome
  e a cliente sumia; "¡Hola! Quiero Más" virava NOME (`nomeDoTexto`); "22"
  (pose) na etapa do pacote caía na IA. Agora: `nomeDoPerfil` (nome do
  WhatsApp utilizável → pula a pergunta e vai direto aos temas), `NAO_E_NOME`,
  `poses_cedo` (pose antes do pacote é anotada e vale no pedido)
- Modelo: resposta livre de venda SEMPRE `claude-sonnet-5-5`
  (`modeloParaMensagem`); Haiku 5.5 só classifica foto e separa preferências
- Bateria: **1159/1159**

**2026-11-04 — Estúdio IA: a Ana resolve (não trava, não chama o Luís à toa)**
- Sem acesso ao banco (MCP sem permissão): análise pelo código; causas das
  travas: (1) `confirmar_equipe` em toda pergunta fora da base → "vou
  confirmar com a equipe" + aviso + precisa_humano; (2) 2× "não entendi" →
  humano FIXO (Ana muda para sempre); (3) `precisa_humano` da IA em qualquer
  objeção → humano fixo; (4) quantidade inexistente ("11 fotos") caía na IA;
  (5) poses além do pacote só dizia "escolha menos"; (6) pagamento só depois
  de fotos + poses + 4 preferências
- Agora: humano só reclamação/reembolso/pede pessoa (pausa NÃO fixa, volta
  sozinha; menor de idade fixo); fora da base responde honesto; trava ADIA
  bloqueia "vou confirmar/verificar"; bloqueio → `resposta_segura` sem aviso;
  prompt com playbook de objeções (caro/golpe/prazo/não existe)
- Máquina: `pacoteInexistente` + `opcoesProximas`, "mais completo/mais
  barato"; poses demais → fica com as primeiras + oferta 1/2 do pacote maior
  (`troca_pacote` → ação `trocar_pacote`, Pix de novo); **Pix/Hotmart sai na
  escolha do pacote** (`pagamento_enviado`); `querPagar` manda na hora;
  comprovante (imagem não-pessoa/PDF) no meio da coleta → confere; pagou
  antes → `ctx.pago` → ao completar `fila` + `tudo_certo_producao`;
  `entrarNaFila` calado durante a coleta; `falarComCliente` troca pago_ok
  por `pago_ok_coleta` na coleta
- Bateria: **1153/1153**

**2026-11-03 — Estúdio IA: catálogo (página + PDF) no idioma do atendimento**
- `src/lib/estudio/catalogo-idiomas.ts` (puro): textos da vitrine nos 4
  idiomas, `?l=pt|pt-pt|es|en` (pt-BR sem parâmetro = links antigos iguais),
  `tituloDoTema` traduzido, frase do WhatsApp no idioma ("I want poses 03,
  12" — `posesDoTexto` lê os números em qualquer idioma)
- Páginas `/estudio/catalogo` e `/[slug]` leem `?l=`; Ana manda
  `linkDoCatalogo(..., idioma)`
- `src/lib/estudio/pdf-catalogo.ts`: gerador de PDF próprio (sem lib nova;
  JPEG via sharp, Helvetica WinAnsi), 4 poses/página + rodapé "geradas por
  IA"; grava `estudio-catalogo/<tema>/catalogo-<tema>-<es|en>.pdf`. Ana:
  português = PDF do PC (senão gerado); es/en = só o do idioma (gera na 1ª
  vez), nunca o PDF em português. Mídias: status PT/ES/EN + "Refazer PDFs"
  (`gerarPdfsCatalogo`); `/api/estudio` maxDuration 300
- Bateria: **1142/1142**

**2026-11-02 — Estúdio IA: Painel de resultado (lucro, custos, anúncio, país)**
- `src/lib/estudio/painel.ts` (puro): KPIs em R$ (USD pela cotação),
  lucro = faturamento − gasto em anúncio − custo de IA (fotos Gemini +
  conversa), custo por venda/lead, ROAS, conversão, comparação com período
  anterior de mesmo tamanho; tabelas por anúncio (gasto, ROAS, lucro) e por país
- Action `painelEstudio` (despachante): gasto vem de `ad_insights` (level ad)
  sincronizado pela aba Tráfego para os ad_id que trouxeram conversa/venda;
  avisa se não há gasto sincronizado. `painel-ui.tsx` substitui OrigemDasVendas
- Bateria: **1132/1132**

**2026-11-01 — Estúdio IA: rastreio de vendas por anúncio + CAPI para mensagens**
- Migration `20261101000000_estudio_ia_anuncios.sql` (PENDENTE no Studio):
  origem no contato (ad_id, ctwa_clid, headline/body/mídia, origem_em +
  *_primeiro; backfill do referral antigo), `estudio_pedidos.ctwa_clid` +
  meta_lead/purchase_enviado_em, meta_erro, meta_tentativas;
  `estudio_anuncios` (cache nome/conjunto/campanha); `estudio_config`
  meta_dataset_id, meta_test_event_code, meta_capi_erro; robô da produção
  também dispara reenvio de evento com erro (<3 tentativas)
- `src/lib/estudio/anuncios.ts` (puro): `anuncioDoReferral`,
  `atualizacaoDeOrigem` (último clique ganha, primeiro guardado, orgânico não
  apaga), `corpoDoEvento` (business_messaging/whatsapp/ctwa_clid, event_id
  `<pedido>-purchase|-lead`), `deveEnviar`, `agruparPorAnuncio`
- `anuncios-servidor.ts`: `obterDataset` (GET/POST /{WABA}/dataset),
  `enviarEventoPedido` (v23.0 /{dataset}/events; LeadSubmitted no fechamento,
  Purchase em `marcarPago` = Pix e Hotmart), `reenviarEventosPendentes`,
  `buscarAnuncio` (Graph, erro de permissão guardado sem quebrar)
- Pedido nasce com origem/ad_id/ctwa_clid (fallback sem as colunas novas)
- Telas: Painel "De onde vem a venda" (por anúncio + Orgânico, período,
  faturamento por moeda, conversa→venda); cartão Meta em Configurações
  (dataset, erro, código de teste); "Veio do anúncio X (campanha Y)" no pedido
- Bateria: **1124/1124**

**2026-10-31 — Estúdio IA, Fase 7 (Hotmart — pagamento internacional em USD)**
- Migration `20261031000000_estudio_ia_hotmart.sql` (PENDENTE no Studio):
  `estudio_config.hotmart_hottok` (só service role) + `hotmart_produto_id`
  (8794754), `estudio_pedidos.hotmart_transacao` UNIQUE, status
  'reembolsado', 5 linhas `estudio_precos` pais='INT' em USD com o link da
  oferta (2/3/5/10/15 = 6,90/8,90/11,90/16,90/21,90)
- Preço por país: BR → BR; fora do Brasil → país, senão 'INT' (antes caía
  no BRL). Ana: fechamento com link `<oferta>&sck=<pedido_id>` no lugar do
  Pix (`hotmart_link`), sem comprovante (`hotmart_print`), lembrete/cobrança
  com o link; `pagaPelaHotmart(dados)`
- Webhook `POST /api/webhooks/hotmart` (o dos funis segue em `[tenantId]`):
  `tratarWebhookHotmart` em `src/lib/estudio/hotmart-servidor.ts` — hottok
  → tenant (401), v2.0.0, pedido por sck → telefone → e-mail já visto,
  confere produto/oferta/valor USD (`original_offer_price`), repetido nunca
  conta 2× (estudio_eventos + UNIQUE), `marcarPago(pago_por='hotmart')` →
  mesma fila/aviso do Pix; estorno → reembolsado/cancelado; sem pedido → aviso
- Telas: cartões Hotmart (URL do webhook, hottok só de escrita) e Preços
  (editar BR/INT) em Configurações; Faturamento por moeda + total estimado
  em R$ no Painel; "Pago via Hotmart · transação" no pedido
- Bateria: **1112/1112**

**2026-10-30 — Estúdio IA: Ana humanizada + correção das 2 fotos juntas**
- Migration `20261030000000_estudio_ia_humano.sql` (PENDENTE no Studio):
  `estudio_travar_conversa` (trava por conversa), `estudio_add_foto` (lista
  atômica), `estudio_contatos.fotos_recebidas/processando_ate`,
  `estudio_mensagens.processada_em/tempos`, preferências e rosto_origem/
  corpo_origem/rosto_recortado no pedido, `estudio_midia_cache`,
  `estudio_avisos`, `estudio_config.humanizar/atraso_max_s`; zera o TEXTO
  personalizado das chaves reescritas (áudios ficam)
- CAUSA RAIZ das fotos: cada webhook rodava a Ana sozinho (corrida) e copiava
  pela ordem → 2 respostas iguais e rosto sobrescrito. Agora `ana/fila.ts`
  (1 execução por conversa, espera 8 s sem mídia nova, fotos em lote),
  classificação Haiku 5.5 (`classificarFoto`) e escolha pura `ana/fotos.ts`
  (mais fechada = rosto, mais aberta = corpo, nunca o mesmo arquivo, recorte
  só como último recurso). "Parou depois das 2 fotos": `avaliarFotosPoses`
  não devolvia pergunta quando faltavam as poses → `oQueFalta` sempre pergunta
- `envio.ts`: voz nativa (`audio.id` + `voice:true`, media_id em cache 29 d),
  "digitando…" (read + typing_indicator) na chegada, atraso 1,2 s + 35 ms/letra
  ±20% [1,5 s; 6 s], áudio 3–5 s, mídia 1,5–2,5 s, descontando o que já passou;
  reação ❤️ (1/10 min) no lugar de texto para "ok"/👍 sem pergunta pendente
- Webhook meta-wa responde 200 na hora e processa com `after()` (maxDuration 300)
- Pacotes: `escolhaDePacote` ("5"=opção 5, "5 fotos"/"o de 5"=qtd, preço,
  ordinal; por extenso confirma); tabela termina com "Responda só com o
  NÚMERO"; IA não lembra, o sistema manda `lembreteDaEtapa`
- Preferências uma por vez (maquiagem → decote → cores → idade), extração
  estruturada (`extrairPreferencias`), cabelo vem da foto
- Avisos: `avisos.ts` (wa_id canônico com/sem 9, modelo `novo_pedido`, push),
  tudo em `estudio_avisos`; Painel com "pedidos na fila" + lista + teste
- Tempos por mensagem (`tempos.ts`) no chat; fotos recebidas no pedido com
  "usar como rosto/corpo"; chave "Digitando e atraso humano" no Atendente
- Bateria: **1098/1098**

**2026-10-29 — Estúdio IA, Fase 5 (fila, produção, ENTREGA AUTOMÁTICA, ajuste)**
- Migration `20261029000000_estudio_ia_producao.sql` (PENDENTE no Studio):
  motor/aprovacao_manual/gemini_api_key/prazo_min/ajustes_gratis/upsell_* em
  `estudio_config`; fila_em, atraso_avisado_em, entrega_iniciada_em (trava),
  api_iniciada_em, ajuste_em/ajuste_poses, upsell_de em `estudio_pedidos`;
  motor/envio_path/enviada_em em `estudio_entregas`; pg_cron
  'estudio-producao' a cada minuto (só chama com trabalho)
- Contrato producao.py intocado: aguardando_producao|ajuste → (PC) gerando →
  (PC) pronto + entregas 'aprovada' em estudio-entregas/<id>/<numero>.png
- `src/lib/estudio/producao.ts` (puro), `gemini.ts` (gemini-3-pro-image 4:5 2K
  + nota gemini-2.5-flash, <7 refaz 1×), `producao-servidor.ts`:
  entrarNaFila (chamado por marcarPago e pela prévia; aviso "💰 Novo pedido
  para produzir … gera o pedido <id>"), gerarPorApi (orçamento de tempo, trava
  6 min, falha → volta p/ site + aviso), entregarPedido (JPEG ≤1600×2000 em
  estudio-clientes/<id>/envio/, prévia com marca "PRÉVIA · Studio
  Fotografico", fotos uma a uma + A6 + ajuste grátis + "+5 com 20% off" →
  entregue), registrarAjuste, criarUpsell (mesmas fotos), avisarAtrasos
- Ana: etapas `entregue`/`ajuste_detalhe` (número da foto + o que mudar →
  ajuste; vencido → humano; "quero mais" → upsell com Pix do valor com desconto)
- Rota `/api/cron/estudio-producao` (maxDuration 300); subaba **Pedidos**
  (fila, fotos, notas, motor, Gerar por API, Refazer, Reenviar, Cancelar);
  cartão **Motor de produção** em Configurações (chave Gemini só de escrita)
- Visualização única: a Cloud API não oferece para envio — não usado
- Bateria: **1075/1075**

**2026-10-28 — Estúdio IA, Fase 4 (Pix por comprovante + cérebro da Ana)**
- Migration `20261028000000_estudio_ia_pix.sql` (PENDENTE no Studio): Pix em
  `estudio_config` (pix_chave/tipo/recebedor, cotacoes), pagamento e dados de
  venda em `estudio_pedidos` (pix_e2e_id UNIQUE, pago_por, forma_pagamento,
  valor_pago_cents, comprovante_path/dados, conferencia_motivo, origem, ad_id,
  veio_de_previa, custo_ia_usd, cancelado_*), `estudio_conhecimento`,
  `estudio_ia_uso` (tokens + custo US$ por chamada)
- Fechamento: resumo + chave Pix (mensagem separada p/ copiar) + A5 + pede
  comprovante. Comprovante (imagem/PDF) → `estudio-clientes/<pedido>/
  comprovante.*` → Sonnet lê → régua pura `src/lib/estudio/pix.ts` (valor,
  recebedor por nome abreviado OU chave mascarada, ≤24h, E2E inédito) →
  'pago' (pago_por=comprovante) ou 'aguardando_conferencia' + aviso. Etapas
  novas `conferindo`/`pago` (sem cobrança). `pix-servidor.ts::marcarPago`
  grava o retrato da venda (origem/ad_id do referral, prévia, custo IA)
- IA (`ana/ia.ts`): Anthropic, `claude-haiku-5-5` no dia a dia,
  `claude-sonnet-5-5` em objeção/reclamação/ambíguo/imagens; saída
  estruturada (json_schema); sistema decide (`decidirResposta`) e trava
  preço/desconto/prazo fora da tabela/base → "vou confirmar com a equipe" + aviso
- Telas: Painel (conferências pendentes + "Pix por comprovante" do dia +
  cancelar/estornar + custo IA do dia), cartão Pix em Configurações, Base de
  conhecimento no Atendente, Aprovar/Recusar + custo IA ao lado da conversa
- Bug da Fase 3 corrigido: "e aí?" era lido como "você é robô?"
- Bateria: **1057/1057**

**2026-10-27 — Estúdio IA, Fase 3 (a Ana + idiomas + catálogo/PDF + push)**
- Migration `20261027000000_estudio_ia_ana.sql` (PENDENTE no Studio):
  `estudio_textos`, `estudio_precos` (BR semeado), `estudio_push`, colunas
  novas em `estudio_contatos`/`estudio_pedidos`, status
  'aguardando_conferencia', VAPID em `estudio_config`, pg_cron
  'estudio-cobrancas' a cada 5 min
- `src/lib/estudio/ana/maquina.ts` PURO (seção 5): inicio→nome→tema→
  [idade_sensual]→pacote→fotos_poses→idade_prefs→aguardando_pagamento;
  prévia grátis; humano; cobranças 10 min/30 min/3 h (máx 3, só na janela).
  IA só para dúvida livre e conferir a foto (`ana/ia.ts`); `ana/executor.ts`
  executa (catálogo = link + PDF "Catálogo <Tema>.pdf" se existir)
- Textos nos 4 idiomas (`ana/textos.ts`), editáveis na subaba **Atendente**;
  subaba **Mídias** (áudios A1–A6 por idioma, imagem do menu, PDFs)
- Web Push sem dependência (`src/lib/estudio/push.ts`); botão 🔔 em Conversas
- Bateria: **1041/1041**

**2026-10-26 — Estúdio IA, Fase 2b (chat do estúdio) + decisões novas do dono**
- Decisões de 23/10 (valem daqui em diante): **sem Asaas** — Pix da chave do
  Luís conferido pelo COMPROVANTE (IA de visão; valor, recebedor, ≤24h,
  `pix_e2e_id` UNIQUE; senão `aguardando_conferencia` + aviso no chat); venda
  internacional (idioma pelo DDI, `estudio_textos`, `estudio_precos`, aceite de
  privacidade; Hotmart só no FIM). Nova ordem: 2b Chat → 3 Ana (idiomas) →
  4 Pix por comprovante → 5 Fila/produção → 6 Prévia/painel → 7 Hotmart
- Migration `20261026000000_estudio_ia_chat.sql` (PENDENTE): colunas novas em
  `estudio_contatos` (pais, idioma, nao_lidas, ultima_msg, modo ana|humano,
  humano_desde, humano_fixo, etapa, notas, precisa_humano), `estudio_mensagens`
  (media_path/mime/nome, autor, erro), `estudio_config.pausa_humano_horas`
- Subaba **Conversas** (`aba-conversas.tsx`): lista + conversa estilo WhatsApp
  Web, polling 5 s/3 s, ✓/✓✓/azul, texto/emoji/várias mídias/voz OGG-Opus
  gravada (webmParaOgg), fotos do pedido, Assumir/Devolver (manual pausa a Ana,
  volta após N h; Assumir é fixo), janela 24h + modelos aprovados fora dela,
  notas e pedidos ao lado
- Mídia recebida baixada NA HORA (`src/lib/estudio/midia.ts`) para
  `estudio-clientes/conversas/<contato>/…`; envio por upload direto assinado
- PWA: `src/app/manifest.ts` (abre no chat), `public/sw-estudio.js`
  (notificação com o app aberto/em segundo plano); manifest/sw liberados no proxy
- `src/lib/estudio/chat.ts` puro (paisDoWaId, bandeira, devolveParaAna, tick…)
- Entrada continua funcionando sem o SQL novo (fallback por coluna)
- Bateria: **1029/1029**

**2026-10-24 — Estúdio IA, Fase 2 (WhatsApp Cloud API do estúdio)**
- Migration `20261024000000_estudio_ia_fase2.sql` — **PENDENTE no Studio**:
  `estudio_config` (token só service role), `estudio_contatos` (wa_id, origem
  anúncio/orgânico, referral, janela 24h/72h), `estudio_mensagens` (dedupe wamid)
- Webhook `/api/webhooks/meta-wa` desvia o phone_number_id do estúdio ANTES do
  inbox (`src/lib/estudio/entrada.ts`); parser ganhou `mediaId` e `referral`
- `src/lib/estudio/whatsapp.ts`: janela, status do número, register com PIN,
  subscribed_apps. Subaba Configurações (`aba-config.tsx`) com testar/
  registrar/inscrever/teste de avisos e últimas conversas; resposta de teste
  1×/30 min; catálogo público ganha botão wa.me com o número do estúdio
- Número do estúdio: +55 21 99077-3595, phone_number_id 1418653454665224,
  WABA 2250778325757289 (Cobrazap, BM LUIS)
- **Fase 2b (webhook override por número)**: a WABA é do app **Cobrazap**
  (1429754142539461), cujo webhook vai para cobrarzap.com.br e NÃO pode mudar.
  Botão "Apontar" faz POST /{phone_number_id} webhook_configuration
  .override_callback_uri → só o número do estúdio vem para o FunilPro.
  Migration `20261025000000_estudio_ia_webhook_override.sql` (PENDENTE):
  `estudio_config.app_secret` (App Secret do Cobrazap) + `verify_token`. Rota
  meta-wa: GET aceita o verify_token do estúdio; POST aceita assinatura do
  Cobrazap (inbox mantém a regra antiga); `src/lib/estudio/assinatura.ts`.
  Token: usuário do sistema "CobrarZap API" (BM no limite de usuários)
- Bateria: **1010/1010**

**2026-10-23 — Estúdio IA, Fase 1 (catálogo)** — projeto completo enviado pelo dono
(ensaio fotográfico com IA vendido pelo WhatsApp; 6 fases, seção 11)
- Migration `20261023000000_estudio_ia_fase1.sql` — **PENDENTE de aplicar no
  Studio** (MCP do Supabase sem permissão em 23/10): tabelas `estudio_temas`,
  `estudio_poses`, `estudio_pedidos`, `estudio_entregas`, `estudio_eventos` com os
  nomes EXATOS da seção 4 (contrato com `producao.py` do PC — teste reprova
  renomeação); buckets `estudio-clientes`/`estudio-entregas` privados e
  `estudio-catalogo` público; RLS + REVOKE anon
- `src/lib/estudio/catalogo.ts` (puro: lerPosesJson, URLs, mensagem de escolha,
  preencherPrompt) + `dados/poses.json` (4 temas × 20 poses do projeto)
- Aba `/estudio-ia` (6 subabas; só Catálogo funcional) via `/api/estudio` +
  `src/lib/estudio/client.ts`; botão Importar (upsert, preserva foto/ativa)
- Público `/estudio/catalogo` e `/estudio/catalogo/<slug>` (tema escuro, número
  grande, seleção → "Quero as poses 03, 12"; botão wa.me entra na Fase 2)
- Bateria: **999/999**

**2026-10-14 — Instagram: clique em botão com emoji + sequência espera o clique**
- Automação PLUGUE EDITOR: clique em "Quero o link 👉" chegou como
  "Quero o link �" (emoji quebrado) → `chaveDoBotao` agora compara só letras e
  números (NFKC, tira emoji/pontuação/U+FFFD; botão só de emoji mantém o antigo)
- 2ª mensagem saía junto com a 1ª e a Meta recusava ("outside of allowed
  window"): `startSequence` PARA no passo com botão de resposta
  (`esperaClique`); clique sem passo pendente continua do passo seguinte
  (`offset` no step_index)
- Bateria: **987/987**

**2026-10-05 — Conteúdos: fim das rajadas + Repostar**
- CAUSA RAIZ dos reels saindo em sequência (04/10 e 05/10 09:20–09:32):
  `puxar_fila` recuava TODOS os seguintes 1 dia às cegas → item ia para o
  passado (cron publica vencido na hora) e empilhava vários no mesmo slot
- Migration `20261005000000_conteudos_fila_sem_rajada.sql` APLICADA:
  puxar_fila em corrente (cada um herda a data do anterior, vaga no passado
  não puxa); reserva só publica vencido há ≤60 min (mais velho vira erro com
  motivo) e no máximo 1 por tipo por rodada
- Ações: editar recusa data no passado; aprovar/aprovar todos/tentar de novo
  com data vencida vão para a próxima vaga; **Repostar** (publicado → agendado
  na data escolhida ou próxima vaga, limpa ig_*)
- Bateria: **982/982**

**Atualização anterior:** 2026-09-23 — Módulo Conteúdos Instagram (aprovação + publicação automática)

**O que foi feito (2026-09-18 a 23, PRs #106–#110):**
- **Renomear quiz no editor + cópia no editor certo** (#106):
  `src/lib/pages/editor-path.ts` (caminhoDoEditor, nomeDaCopia); `renomearQuiz`
  pelo despachante
- **Tamanho do título por bloco** (#107): `src/lib/quiz/tipografia.ts`
  (pequeno/médio/grande/gigante em clamp(); padrão = tamanho de hoje; campo
  herda 'pequeno'); `BlockConfig.title_size`
- **Resetar dados completo** (#108): apaga eventos (fonte de "entraram"),
  zera views/conversions, investimento opcional; StatsBar recarrega; modal
- **Excluir leads escolhidos** (#109): `excluirLeadsDoQuiz` filtrado por
  quiz+tenant; caixas na tabela, "selecionar todos" sobre a lista filtrada,
  lixeira no drawer
- **Conteúdos Instagram** (#110): tabela `conteudos_instagram` (tenant_id,
  RLS), bucket `conteudos-instagram`, RPCs `proxima_data_livre` (reel 06:00 /
  carrossel 15:00 Brasília, ignora descartado), `puxar_fila`,
  `reservar_conteudos_para_publicar` (SKIP LOCKED); painel `/conteudos`
  (abas, calendário semanal, card com preview, 125 chars, aprovar/descartar/
  editar/tentar de novo/publicar agora); `src/lib/instagram/publicar.ts`
  (REELS + CAROUSEL, alt_text com fallback); cron
  `/api/cron/publicar-instagram` + workflow `publicar-instagram.yml` (10 min,
  CRON_SECRET); contrato `docs/contrato-skills-conteudo.md`. Migration
  `20260923000000_conteudos_instagram.sql` APLICADA. Conta única (token da
  plataforma); conta_instagram_id preenchido pelo publicador via /me
- Bateria: **876/876**

**Atualização anterior:** 2026-09-15 — Landing de venda /quiz + pagamento Stripe só do Quiz

**O que foi feito (2026-09-15, PR #104):**
- **Landing pública `/quiz`** (`src/app/quiz/{page,quiz-landing}.tsx`): hero
  com demo viva do quiz no celular, recursos, portal do cliente (exemplo
  rotulado), comparação, preço único vindo do admin, FAQ, CTA. Sem segredo
  no cliente, sem depoimento inventado
- **Stripe só do Quiz, SEM env nova**: chaves em `platform_settings`
  (seção em /admin/settings: secret key, webhook secret, price id, preço
  exibido, exigir pagamento). `src/lib/billing/stripe.ts` (fetch + HMAC),
  `src/lib/billing/quiz-venda.ts` (régua pura), `compra.ts` (liga compra ao
  tenant), `POST /api/checkout/quiz`, `POST /api/webhooks/stripe`.
  Cadastro `?plano=quiz&cs=…` só passa sessão PAGA quando o dono exige.
  Proxy: `/quiz` e checkout públicos por rota EXATA (não prefixo)
- Migration `20260916000000_venda_quiz_stripe.sql` APLICADA
- **Pendência do dono**: em dashboard.stripe.com criar produto "Quiz"
  (preço recorrente), webhook → `/api/webhooks/stripe` (eventos
  checkout.session.completed, invoice.paid, customer.subscription.deleted),
  colar as chaves em /admin/settings; ligar "exigir pagamento" quando
  quiser fechar o link gratuito
- Bateria: **818/818**

**Atualização anterior:** 2026-09-14 — Quiz premium + plano QUIZ avulso; multiatendimento WhatsApp oficial completo

**O que foi feito (2026-09-14, PRs #101–#102):**
- **Quiz design premium** (PR #101): `src/lib/quiz/cores.ts` deriva a família
  da cor primária (gradiente, sombra colorida, brilho de foco, contraste WCAG,
  orbes); renderer com fundo decorado, cabeçalho "3 / 7" + progresso em
  gradiente, card de conteúdo, opções A/B/C em cascata, imagens 4:3 com
  legenda, botões em gradiente, resultado com anel animado; presets Aurora/
  Midnight/Sunset; `theme.decor` e `theme.option_style` na aba Design
- **Plano QUIZ** (PR #102): `src/lib/planos/acesso.ts` (rotaPermitida,
  homeDoPlano, tiposDePaginaDoPlano, planoDoLinkDeVenda); migration
  `20260915000000_plano_quiz.sql` APLICADA; gate no AppShell + menu filtrado;
  login/onboarding pela home do plano; **link de venda `/register?plano=quiz`**
  cria o tenant já no plano; Admin aceita 'quiz'; Páginas só cria Quiz

**O que foi feito (2026-08-26 a 09-13, PRs #87–#100) — WhatsApp oficial:**
- Plano em `PLANO-WHATSAPP-MULTIATENDIMENTO.md`; inbox `/whatsapp` (Cloud API):
  webhook `/api/webhooks/meta-wa`, janela 24h como UX (templates), IA de
  plantão (canal 'cloud'), 💰 Vendido → kanban (`src/lib/sales/fechar-lead.ts`,
  compartilhado com Mercos), demo sem conectar a Meta, departamentos +
  distribuição inteligente (afinidade → menos ocupado/rodízio), trava de tag
  ao resolver, gestor atribui/transfere, ⚡ automação (enrollLeadsInFunnel),
  mídia (📎), catálogo de produtos (📦), fila ⏳ Esperando, 🔥 Quentes
  (quiz+agente → chat), gravador de voz com WebM→OGG puro
  (`src/lib/whatsapp-cloud/webm-para-ogg.ts`); Mercos webhook + recorte por
  funil; valor manual da venda no portal; casamento por telefone com DDD
- Bateria: **800/800**

**Atualização anterior:** 2026-08-25 — Agente: gate/contato, portal de agentes, origem, comando /, atendimento ao vivo

**O que foi feito (2026-08-25, PRs #80–#86):**
- **Agente pede contato só com lead quente** (PR #80): `src/lib/agents/gate.ts`
  (statusDoGate determinístico pela última resposta), opção capture_mode
  'qualified' no wizard; formulário NUNCA junto dos botões de escolha
- **"Anônimo" resolvido — causa raiz** (PR #81): `leads.funnel_id` era NOT
  NULL e o agente standalone insere lead sem funil → insert falhava calado.
  Migration solta o NOT NULL (APLICADA); inserts logam erro;
  `src/lib/agents/contato.ts` (extractContact + nomeNoTranscript) recupera o
  nome do transcript nas conversas antigas
- **Contato nunca pedido 2x** (PR #82): motor lê name/email/phone do lead,
  `contatoJaConhecido()` entra no prompt, schedule usa cadastro como fallback
- **Portal do cliente para AGENTES** (PR #83): mesmas telas do portal de quiz
  com fonte `agent_conversations`; quente = ATINGIU O OBJETIVO do agente
  (`src/lib/agents/portal-core.ts::atingiuObjetivo` — reunião conta sempre);
  públicos quentes/agendados/com_contato/todos; transcrição opt-in;
  migration `20260902000000_portal_agentes.sql` APLICADA; botão 🔗 Portal no
  card do agente; salvar por um lado (quiz⇄agente) não apaga o outro
- **Origem por canal** (PR #84): coluna Origem + filtro por canal + quadro
  "qual canal converte mais" nas conversas do agente; test drive fora das contagens
- **Comando "/" cala o agente** (PR #85): eco da mensagem do dono (fromMe /
  is_echo) começando com '/' pausa a conversa ('/on' devolve); silêncio TOTAL
  (`src/lib/agents/comando.ts`); furo fechado: motor não abre conversa nova
  por cima da assumida
- **Atendimento ao vivo** (PR #86): drawer de conversas com Assumir/Responder/
  Devolver; GET público de polling p/ chat web (só entrega em modo humano);
  entrega WhatsApp/Instagram na hora
- Bateria: **692/692**

**Atualização anterior:** 2026-08-24 — Portal do cliente completo (equipe, kanban, custos por período, modo vagas)

**O que foi feito (2026-08-19 a 23):**
- **Gestor de Tráfego — Fase 1 COMPLETA** (PRs #48–#50): sincronização Meta
  recorrente (workflow `trafego-sync.yml` de hora em hora, sem actions
  externas; endpoint `/api/trafego/sync` com `evaluateCronAuth`, orçamento de
  tempo por conta), ROAS real (`src/lib/trafego/roas.ts`: ad_insights ×
  sales, estorno sai do faturado, venda sem origem em balde visível), painel
  `/trafego` (zero nunca é resposta: cada estado tem texto próprio; aviso de
  token vencendo) e agente analista DETERMINÍSTICO
  (`src/lib/trafego/diagnose.ts`: 8 regras com limites explícitos, grava em
  `traffic_diagnoses` no cron, sem IA — custo zero e auditável)
- **Duplicar página corrigido** (PR #51): copiava lista fixa de 5 colunas e o
  quiz (`quiz_data`) ficava de fora — cópia nascia vazia. Regra invertida em
  `src/lib/pages/duplicate.ts` (lista do que NÃO copiar); perguntas v1
  copiadas com vínculos reapontados
- **Portal do cliente** (PRs #52–#56): UM acesso (link `/ql/<token>` + senha
  scrypt) com VÁRIOS funis; dono decide público por funil (padrão só
  concluídos = lead quente 🔥), botão WhatsApp (wa.me com DDI deduzido),
  cliente marca desfecho (novo/contactado/agendado/fechado/perdido →
  `portal_lead_status`), faixa de conversão "entraram X → chegaram Y = Z%",
  investimento manual por dia (`quiz_spend_entries`) → CPL e CPL-quente no
  portal. CSV/PDF com coluna Situação
- **CAUSA RAIZ das server actions mudas** (PR #56): `export type { ... }` em
  arquivo 'use server' NÃO é apagado pelo Turbopack → ReferenceError no init
  do módulo → TODAS as actions do grafo falham mascaradas ("Server Components
  render... digest"). Era o editor mudo, leads girando, modal em branco.
  Teste varre src/app/actions e reprova o padrão. Defesa extra: painel do
  quiz migrou para HTTP (`/api/painel-quiz` despachante com whitelist +
  `src/lib/quiz/painel-client.ts` com mesmas assinaturas via typeof import;
  carga do editor via `/api/quiz-editor-load/[id]`) — imune a id de build
  embutido (dois deploys por merge = janela dupla de skew)
- **Portal do cliente — rodada 2** (PRs #58–#67): editar acesso sem trocar
  link/senha; público `com_contato` (lead que deixou telefone/e-mail = 🔥,
  mesmo sem clicar no botão final) e `paginas` (só quem preencheu as páginas
  marcadas); sessão 12h em cookie httpOnly assinado (chave = password_hash;
  trocar senha derruba sessões; F5 não desloga); nome derivado das respostas
  (estrutura + fallback por FORMATO — quiz reeditado troca ids de bloco);
  respostas de páginas escolhidas visíveis por lead; filtro por dia (lista,
  métricas, custos e CSV com o MESMO recorte — `src/lib/quiz/custos.ts`
  compartilhado dono/cliente); kanban largura total com drag-and-drop; custo
  por venda (fechados); régua real de conclusão (`idsQueConcluiram`: viu a
  última página = chegou ao final); EQUIPE sem login (portal_members,
  responsável por lead, rodízio manual/automático, métricas por vendedor,
  msg padrão do WhatsApp {nome}, selo ⏰ +24h); modo por funil
  vendas/vagas (vocabulário: Candidatos/Entrevista/Contratado); renomear
  página na lista (slug intocado)
- Migrations pendentes do portal (Studio): `20260826000000_portal_paginas`,
  `20260827000000_portal_publico_paginas`, `20260828000000_portal_equipe`,
  `20260829000000_portal_modo` (as ações avisam na tela qual falta)
- Bateria HONESTA: `npm run test:cs` → **622/622**

**Migrations pendentes de aplicar no Studio (hcadyqktfowfkxsbogmj):**
- `20260818000000_trafego_fase1.sql` — APLICADA (confirmado 2026-08-19)
- `20260822000000_quiz_share_links.sql` — APLICADA (confirmado 2026-08-23)
- `20260823000000_client_portals.sql` — PENDENTE (portal do cliente)
- `20260824000000_quiz_spend.sql` — PENDENTE (investimento manual)

**Pendências do usuário:** regerar links de anúncio com utm_ad_id (sem isso a
atribuição de venda não fecha e o analista acusa rastreamento furado);
disparar/aguardar 1ª sincronização Meta e conferir /trafego.

**Próximos do tráfego:** CPL automático da Meta no portal; tela de
conectar/reconectar conta de anúncio (multi-conta); Fase 2 (copiloto) e
Fase 3 (piloto automático — iniciar App Review `ads_management` em paralelo).

**Atualização anterior:** 2026-07-19 — Instagram estilo ManyChat (automações, sequências, editor canvas)
**O que foi feito (2026-07-19, sessão Instagram):**
- **Integração Instagram** (API com login do Instagram, app publicado): webhook `/api/webhooks/instagram` (GET handshake IG_VERIFY_TOKEN + POST assinado IG_APP_SECRET), lib `src/lib/instagram` (DM, reply comentário, private reply, quick replies, button template, listar posts, getConnectedAccount); env: IG_ACCESS_TOKEN/IG_APP_SECRET/IG_VERIFY_TOKEN
- **Automações estilo ManyChat** (`ig_automations` + página /instagram na sidebar): post específico (seletor com thumbnails) ou todos, palavras-chave, respostas públicas rotativas, sequência de DMs (`dm_steps`: espera min/h + texto + botões 🔗 link / 💬 resposta rápida que renova janela 24h), captura de lead (tag + matrícula em funil), IA assume em resposta livre; quick reply adianta próximo passo, resposta livre cancela sequência; `ig_sequence_jobs` processado no cron
- **Editor visual em canvas** `/instagram/[id]/editor` (React Flow): nó gatilho → resposta pública → mensagens com arestas rotuladas com a espera; painel lateral de edição
- Canal 'instagram' no motor do agente + bloco message do funil envia DM (fallback automático p/ lead IG sem telefone); página pública /privacidade (LGPD) p/ publicação do app Meta
- Agente: test drive resiliente/paralelo + auto-correção substitui (não acumula) + cap 8 correções; leads capturados por IGSID em `leads.metadata.ig_user_id`

**O que foi feito (2026-07-11/12, sessão agentes):**
- **Agendamento de reuniões**: `agent_meetings` + `scheduling_config` (dias/horários, duração, intervalo, antecedência), slots em America/Sao_Paulo, anti double-booking, link Google Agenda sem OAuth, página /agents/[id]/meetings (canceladas ocultas), coleta obrigatória nome+email+whatsapp, anti-reagendamento (lead que agradece não re-agenda), lembrete automático ~1h antes (WA+Resend) de carona no cron do queue
- **Gate de qualificação por faixa**: botões de investimento configuráveis (pergunta+faixas agenda/não-agenda), fail_message+fail_link (Instagram) p/ reprovados, trava anti-repetição de botões, disqualified status
- **Humanização/inteligência**: persona real anti-robô, playbook de objeções, sinais de compra, anti-âncora de preço (prioridade máx), handoff por palavra inteira, hora do Brasil, nome do lead, encerramento de conversa terminal, captura determinística de contato (regex email/fone + heurística nome), conversa web adota lead_id
- **Canais por agente**: channels[] (whatsapp/web/ambos); instância WA "só para envios" quando agente é web-only
- **Chat web**: persistência localStorage 24h, timestamps, botões de choices (faixas/horários/sim-não), botão add-agenda, tema WhatsApp, avatar, pixel FB (PageView/Lead/InitiateCheckout), OG image
- **Follow-up automático**: followup_config (1ª/2ª retomada), texto gerado pela IA com contexto, via WA, cron
- **Áudio WhatsApp**: transcrição Whisper (OPENAI_API_KEY opcional; sem chave pede texto)
- **Test drive**: /api/agents/[id]/testdrive simula 3 leads difíceis + avaliação com notas/melhorias
- **Funil de métricas** na página de conversas; visto duplo ✓✓; excluir conversas; layout moderno (cards gradiente, galeria 14 templates)
- Migrations aplicadas via MCP: agent_channels, agent_meetings(+contact/reminder), agent_followups, update regras Ana

**O que foi feito antes (2026-07-03):** Execução do plano (landing conversacional + agente v2 + 20 bugfixes do quiz)
**O que foi feito (execução do PLANO-LANDBOT-AGENTES-QUIZ.md):**
- **Sprint 1 (segurança/críticos)**: submit do quiz deriva tenant no server (era forjável pelo body — escrita cross-tenant); `conversions_count` via RPC `increment_page_conversions`; removido `exec_sql` por request; RichTextField `key={block.id}` + toolbar em portal `position:fixed`; `handleNextWithAnswer` sem efeitos colaterais no updater; validação só de blocos revelados; endpoint de chat valida tenant + plano Scale
- **Sprint 2 (altos + custo agente)**: auto-advance só com 1 escolha/página; score recalculado de `answers` (Voltar não duplica); validação email/telefone; slug de publicação único; autosave com guard de sequência; prompt caching (Anthropic `cache_control`); PDF vazio avisa; **action `route` matricula no `target_funnel_id`** (era campo morto)
- **Sprint 3 (Landing conversacional / Landbot)**: migration `ai_agents.public_slug/public_enabled/landing_config` + `agent_conversations.channel`; `processAgentMessage({channel:'whatsapp'|'web'|'test'})`; endpoint público `/api/agents/public/[slug]/chat` (resolve por slug, rate limit, cria lead+lead_source com UTMs, injeta payment_link na venda); rota `/a/[slug]` + `ChatLanding` (tema, digitando, quick replies, captura inline/gate, botão de compra, mobile 100dvh); passo "Landing" no wizard
- **Sprint 4**: 6 templates de agente por nicho (galeria no wizard); bugfixes #13/#15/#16/#17/#20/#26/#28/#29
- **Sprint 5 (agente v2)**: aba **Q&A de treino** no wizard (`agent_documents.doc_type='faq'`, prioridade no prompt); **feedback loop** — botão "marcar resposta ruim" nas conversas + modal "o que ele deveria ter dito" que grava correção (`doc_type='correction'`, seguida sempre no prompt)
- Migrations aplicadas via MCP: `increment_page_conversions`, `agent_product_prices_and_page_url`, `agent_landing_public`, `agent_qa_and_feedback`
- **Ainda pendente**: test drive com checklist automático, versionamento de prompt, RAG pgvector (só se docs grandes), tool-use nativo p/ actions; bugs baixos #14/#18/#19/#21/#22(parcial)/#25/#27/#30/#31

**O que foi feito antes:**
- Quiz Builder paridade Inlead (2026-07-03):
  - **17 blocos novos** em `quiz-v2.ts`/`quiz-editor-v2.tsx`/`quiz-renderer-v2.tsx`: Data/Altura/Peso (Formulário), Vídeo-resposta (Quiz), Áudio (Mídia), Alerta/Notificação/Loading/Nível (categoria Atenção), Preço (Landing), Checklist/Antes-Depois/Carrossel (Estrutura), Métricas/Gráficos (Gráficos, CSS puro sem lib), Espaço/HTML-Script (Personalização)
  - **Texto rico flutuante**: `src/components/quiz/rich-text-field.tsx` — contentEditable + toolbar flutuante (B/I/U/tachado, alinhamento, cor, tamanho, link, lista) via `document.execCommand`; substitui o textarea cru no bloco Texto
  - **Aparição temporizada**: `BlockConfig.appear_delay` (segundos) em TODOS os blocos; componente `TimedBlock` no renderer esconde/revela com fade-in; campo "⏱ Aparecer após" no editor
  - Refactor: `NON_INPUT_BLOCKS`/`LANDING_BLOCKS` Sets centralizados no renderer (antes ~4 arrays hardcoded repetidos) — todo bloco não-pergunta entra neles
  - Componentes auxiliares no renderer: `NotificationBlock` (prova social rotativa), `LoadingBlock` (barra + auto-advance), `CarouselBlock`, `PieChart` (conic-gradient)
- Migrations aplicadas no Supabase (2026-07-02): todas as migrations pendentes + bucket `quiz-assets` + `increment_agent_activations` + `activations_reset_at` + plano do tenant = scale — banco 100% em dia com o código
- Correções agente IA (2026-07-02):
  - **Bug crítico corrigido**: agente standalone não respondia — `sendPartsViaWhatsApp` só resolvia instância via funil; agora resolve via `ai_agents.whatsapp_instance_id` primeiro (leads standalone têm `funnel_id null`)
  - `src/lib/agents/chat.ts` reescrito: `callAnthropic` com retry 429/529, erro explícito se key ausente, erros não viram "resposta" ao lead; reset mensal de `activations_used`; incremento atômico via RPC `increment_agent_activations`; conversa duplicada reaproveitada (unique index parcial); `resumeFunnel` sempre limpa `agent_active`; try/catch por parte no envio WA
  - Webhook Evolution: `maxDuration = 60`; idempotência via tabela `processed_wa_messages` (dedupe por `key.id`); auto-recuperação de lead preso em `agent_active` sem bloco resolvível; processamento síncrono com `await` (fire-and-forget era morto pelo Vercel — causa raiz do agente mudo)
  - Migration: `supabase/migrations/20260702000000_agent_fixes_quiz_v2.sql` — **aplicar manualmente no Supabase Studio**
- Quiz Builder nível Inlead (2026-07-02):
  - Temas: `QuizSettings.theme` (5 presets clean/dark/gradient/minimal/bold, fonte Google Fonts, fundo cor/gradiente/imagem, card flat/shadow/glass, cantos de botão, dark mode) — `src/lib/quiz/theme.ts` (resolveTheme compartilhado editor+renderer); aba 🎨 Design no painel do editor; logo renderizada no topo
  - Blocos landing: hero, testimonials, features, faq, countdown (evergreen via localStorage ou data fixa) — categoria "Landing" na palette; página só-landing com hero CTA esconde botão "Próximo"
  - Upload de imagens: bucket Supabase Storage `quiz-assets` (criado na migration), action `uploadQuizImage` em `src/app/actions/upload.ts`, componente `ImageUploadField` (modo normal + compact); usado em bloco imagem, opções de resposta (`BlockOption.image_url` → grid de cards 2 col), hero, depoimentos, logo, fundo do tema
  - Pixel por etapa: `BlockConfig.pixel_event` (Lead/CompleteRegistration/InitiateCheckout/Purchase/custom) em button/final_capture, disparado via `fbq` no `fireIntegrations`; `QuizSettings.pixel_id` por quiz com fallback ao pixel global do tenant em `/pg/[slug]/page.tsx`
- Correção Meta Pixel (2026-07-02): campo lido errado em `/f/[id]` (`pixel_meta_id` → `meta_pixel_id`); pixel adicionado a todas as páginas `/pg/[slug]`
- Etapa 1: Next.js 16.2.6 scaffolded, dependências instaladas, estrutura de pastas, lib stubs, schema SQL (15 tabelas + RLS)
- Etapa 2: Auth completo — login, registro, onboarding multi-tenant, middleware de proteção de rotas, deploy na Vercel funcionando
- Etapa 3: Builder visual React Flow completo
- Etapa 4: Motor de execução BullMQ completo
- Etapa 5: Integração WhatsApp Evolution API completa
- Etapa 7: Rastreamento UTM completo
- Etapa 8: Webhooks de pagamento completos + carrinho abandonado
- Etapa 10: Painel de métricas completo
- Etapa 12A: Painel Admin Master completo
- Correções motor (2026-05-31): Evolution API v2, middleware, delay, condition, upload, triggers por produto
- Etapa 13: Editor de Páginas com Craft.js completo
- Melhorias /leads (2026-06-18): filtro multi-tag (TagDropdown com checkboxes), bulk actions bar (WA + enroll + add tag + delete), WA modal com chips de variáveis clicáveis, server actions bulkDeleteLeads/bulkAddTag
- Etapa 14: Formulário interativo tipo quiz (2026-06-18):
  - Migration: tabelas `interactive_questions` + `interactive_responses`, constraint `pages.page_type` atualizada para incluir 'interactive'
  - **IMPORTANTE**: migration em `supabase/migrations/20260618000000_interactive_quiz.sql` — aplicar manualmente no Supabase Studio do projeto `hcadyqktfowfkxsbogmj` (MCP não tem acesso a este projeto)
  - `src/app/actions/quiz.ts` — server actions: `getQuizQuestions`, `saveQuizQuestions`, `publishQuizPage`, `getQuizAnalytics`
  - `src/app/(dashboard)/pages/[id]/quiz-editor/page.tsx` — server component carrega page + questions + funnels
  - `src/components/quiz/quiz-editor-client.tsx` — editor React Flow com:
    - Nodes por tipo de pergunta (9 tipos: single_choice, multi_choice, text_short, text_long, scale, email, phone, final_capture, result)
    - Handles de saída POR OPÇÃO (usando useLayoutEffect para medir posições reais no DOM)
    - Painel direito de edição: texto, subtítulo, tipo, opções (emoji+label), toggle required, config de resultado
    - Nó "Resultado" com: profile identifier, result_text, CTA text/URL, funil ativado
    - Palette esquerda com todos os tipos de pergunta
    - Barra superior: voltar, salvar, publicar
  - `src/app/pg/[slug]/page.tsx` — atualizado: quando `page_type='interactive'` carrega questions e renderiza QuizRenderer
  - `src/app/pg/[slug]/quiz-renderer.tsx` — renderer público animado completo
  - `src/app/api/quiz/[pageId]/submit/route.ts` — API pública de submissão com criação de lead + funil
  - `src/proxy.ts` — `/api/quiz/` adicionado às PUBLIC_PREFIXES
  - `src/app/(dashboard)/pages/pages-client.tsx` — tipo 'interactive' (🧠 Quiz) no modal de criação
- Etapa 15: Agentes IA treináveis (2026-06-19):
  - Migration: `supabase/migrations/20260619000002_ai_agents.sql` — tabelas `ai_agents`, `agent_documents`, `agent_conversations`, `agent_messages` + RLS via `current_tenant_id()`
  - **IMPORTANTE**: aplicar migration manualmente no Supabase Studio (projeto hcadyqktfowfkxsbogmj)
  - `src/app/actions/ai-agents.ts` — CRUD, listAgents/getAgent/createAgent/updateAgent/deleteAgent, activate/pause, listFunnels/listWhatsappInstances, getAgentStats, listConversations, getConversation
  - `src/app/api/agents/[agentId]/chat/route.ts` — motor de conversação via Claude Haiku (claude-haiku-4-5), system prompt dinâmico, tag de ação `|||ACTION:{...}|||`, business hours, max messages, handoff por palavra-chave, persistência de mensagens, incremento de activations
  - `src/app/api/agents/[agentId]/documents/route.ts` — upload (PDF via pdf-parse + texto), GET, DELETE
  - `src/app/(dashboard)/agents/page.tsx` + `agents-client.tsx` — listagem, overlay de upgrade se plano != scale, cards com métricas, modal de teste
  - `src/components/agents/agent-wizard.tsx` — wizard 5 steps (identidade, produto+docs, personalidade, objetivo, revisão+teste)
  - `src/components/agents/agent-test-chat.tsx` — chat de teste (testMode)
  - `src/app/(dashboard)/agents/[id]/conversations/page.tsx` + `conversations-client.tsx` — tabela de conversas + drawer com transcript
  - Sidebar: item "Agentes IA" (ícone Bot) entre Páginas e Métricas
  - `ANTHROPIC_API_KEY` necessária no env. Bloco de funil "Agente IA" no builder React Flow ainda não implementado (apenas estrutura/restrição de plano prontas)

**Próximos passos:**
- **Content Studio**: foto de perfil da marca no lugar do círculo de iniciais
  (upload no app + composição circular na capa e nos slides internos)
- **Content Studio**: rodar `npm run test:cs` antes de qualquer merge — o
  runner é a única conferência confiável da bateria (487/487 hoje)
- **PENDENTE URGENTE**: Aplicar migrations no Supabase Studio (projeto hcadyqktfowfkxsbogmj): `20260618000000_interactive_quiz.sql`, `20260619000000_quiz_leads.sql`, `20260619000001_quiz_webhook_logs.sql`, `20260619000002_ai_agents.sql`, `20260702000000_agent_fixes_quiz_v2.sql`
- Testar agente standalone com mensagem real após deploy + migration
- Etapa 6: Integração e-mail (Resend + sequências)
- Etapa 9: Integração API Meta (ad_spend + métricas)
- Etapa 11: Templates + marketplace
- Etapa 12B: Planos + billing (Asaas) — falta implementar
- Etapa 15 (resto): bloco "Agente IA" no builder React Flow

---

## 📝 Decisões técnicas importantes

| Decisão | Motivo |
|---------|--------|
| React Flow para o builder | Única lib madura para canvas drag-and-drop no ecossistema React |
| BullMQ + Redis para filas | Essencial para não travar quando múltiplos tenants disparam funis simultâneos |
| lead_source imutável | Garante atribuição correta mesmo que o lead compre semanas depois |
| Classificador antes do agente | Evita chamar IA para respostas simples (sim/não/números), reduz custo 80% |
| block_type extensível | Permite adicionar 'form' e 'page' na Fase 2 sem alterar o motor de execução |
| Webhook por tenant | URL única por tenant + plataforma, facilita debugging e isolamento |
| Agente só no Scale | Protege o sistema de bugs em produção, vira diferencial de upgrade |
| Resend para email | Zero configuração, integração nativa Next.js, custo praticamente zero na escala inicial |
| Evolution API v2 body format | `{ number, text }` — NÃO usar `{ textMessage: { text } }` que é formato v1 |
| Cron via VPS + Vercel crons | VPS tem `* * * * *` no crontab chamando `/api/queue/process`; Vercel também tem cron no vercel.json como backup |
| Middleware whitelist | `/api/queue/process` e `/api/quiz/` devem estar em PUBLIC_PREFIXES no proxy.ts para funcionar sem sessão |
| Quiz handles por opção | useLayoutEffect mede posição real do DOM para posicionar handles React Flow — mais robusto que cálculo estático |
| Quiz first question detection | Primeira pergunta = a que NÃO aparece como target em nenhuma opção/next_question_id |
