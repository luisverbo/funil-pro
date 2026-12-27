// Ponte do Alfred: cópia na entrada, Ana muda, envio da fila (uma vez só) e segurança.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { copiarParaAlfred, enviarFilaDoAlfred, erroDaLinha, ehVoz, tipoParaInbox } from '@/lib/estudio/alfred'
import { processarEntradaEstudio, type ConfigEstudio } from '@/lib/estudio/entrada'
import { falarComCliente } from '@/lib/estudio/ana/executor'

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
type Linha = Record<string, unknown>
type Banco = Record<string, Linha[]>

/** Supabase de mentira em memória: só o que a ponte usa. */
function falso(b: Banco): SupabaseClient {
  let seq = 0
  const from = (t: string) => {
    const filtros: ((l: Linha) => boolean)[] = []
    let upd: Linha | null = null, ins: Linha | null = null, max = Infinity
    const roda = () => {
      const tab = (b[t] ??= [])
      if (ins) {
        if (ins.wamid && tab.some(x => x.wamid === ins!.wamid)) return { data: null, error: { code: '23505', message: 'duplicate' } }
        const l = { id: `${t}-${++seq}`, ...ins }; tab.push(l); return { data: [l], error: null }
      }
      const r = tab.filter(l => filtros.every(f => f(l))).slice(0, max)
      if (upd) for (const l of r) Object.assign(l, upd)
      return { data: r.map(l => ({ ...l })), error: null }
    }
    const um = async () => { const r = roda(); return { data: r.data?.[0] ?? null, error: r.error } }
    const q: Linha = {
      select: () => q, order: () => q, limit: (n: number) => { max = n; return q },
      insert: (l: Linha) => { ins = l; return q }, update: (l: Linha) => { upd = l; return q },
      eq: (c: string, v: unknown) => { filtros.push(l => l[c] === v); return q },
      is: (c: string, v: unknown) => { filtros.push(l => (l[c] ?? null) === v); return q },
      lt: (c: string, v: string) => { filtros.push(l => l[c] != null && String(l[c]) < v); return q },
      maybeSingle: um, single: um,
      then: (ok: (v: unknown) => unknown, ruim?: (e: unknown) => unknown) => Promise.resolve(roda()).then(ok, ruim),
    }
    return q
  }
  const storage = { from: () => ({
    createSignedUrl: async (p: string) => ({ data: p.includes('nao-existe') ? null : { signedUrl: `https://x/${p}` } }),
    download: async () => ({ data: new Blob([new Uint8Array([1])]) }),
  }) }
  return { from, storage, rpc: async () => { throw new Error('a Ana não pode rodar aqui') } } as unknown as SupabaseClient
}

/** Meta de mentira: guarda o que seria enviado. */
async function comMeta<T>(fn: (enviados: Linha[]) => Promise<T>, falha?: string): Promise<T> {
  const real = globalThis.fetch, enviados: Linha[] = []
  globalThis.fetch = (async (url: string, o: RequestInit) => {
    if (String(url).endsWith('/media')) return new Response(JSON.stringify({ id: 'MID' }))
    const corpo = JSON.parse(String(o?.body ?? '{}')) as Linha
    if (corpo.status === 'read') return new Response('{}')
    enviados.push(corpo)
    return falha ? new Response(JSON.stringify({ error: { message: falha } }), { status: 400 }) : new Response(JSON.stringify({ messages: [{ id: `wamid.S${enviados.length}` }] }))
  }) as typeof fetch
  try { return await fn(enviados) } finally { globalThis.fetch = real }
}

const em = (min: number) => new Date(Date.now() + min * 60e3).toISOString()
const base = (atendente: string, extra: Linha = {}): Banco => ({
  estudio_config: [{ tenant_id: 'T', phone_number_id: 'PN', access_token: 'tok', ativo: true }],
  estudio_contatos: [{ id: 'C', tenant_id: 'T', wa_id: '5521999', nome: 'Maria', atendente, modo: atendente === 'ana' ? 'ana' : 'humano', humano_fixo: atendente !== 'ana', janela_ate: em(600), origem: 'organico', ...extra }],
})
const fila = (l: Linha): Linha => ({ id: 'L1', wa_id: '5521999', tipo: 'texto', conteudo_texto: 'Oi, Maria!', media_path: null, criado_em: em(-1), enviada_em: null, erro: null, iniciada_em: null, ...l })
const cfg: ConfigEstudio = { tenant_id: 'T', phone_number_id: 'PN', access_token: 'tok', ativo: true, resposta_teste: null }
const recebida = (wamid: string) => ({ de: '5521999', nome: 'Maria', wamid, tipo: 'texto', tipoBruto: 'text', corpo: 'oi', timestamp: Math.floor(Date.now() / 1000) }) as unknown as Parameters<typeof processarEntradaEstudio>[2]

const tests: Record<string, () => void | Promise<void>> = {
  'cliente escreve em conversa do Alfred: vai para a inbox e a Ana não roda nem responde': () => comMeta(async env => {
    const b = base('alfred')
    await processarEntradaEstudio(falso(b), cfg, recebida('w1'))
    assert.equal(b.alfred_inbox.length, 1)
    const l = b.alfred_inbox[0]
    assert.deepEqual([l.wa_id, l.cliente_nome, l.tipo, l.conteudo_texto, l.wamid], ['5521999', 'Maria', 'texto', 'oi', 'w1'])
    assert.ok(b.estudio_mensagens[0].processada_em)   // não fica na fila da Ana
    assert.equal(env.length, 0)
  }),
  'reenvio da Meta não duplica na inbox': () => comMeta(async () => {
    const b = base('alfred'), a = falso(b)
    await processarEntradaEstudio(a, cfg, recebida('w1')); await processarEntradaEstudio(a, cfg, recebida('w1'))
    assert.equal(b.alfred_inbox.length, 1)
    await copiarParaAlfred(a, { wa_id: '5521999', nome: null, tipo: 'texto', texto: 'oi', media_path: null, wamid: 'w1' })
    assert.equal(b.alfred_inbox.length, 1)
  }),
  'conversa com o Luís: nada vai para o Alfred': () => comMeta(async () => {
    const b = base('humano')
    await processarEntradaEstudio(falso(b), cfg, recebida('w1'))
    assert.equal(b.alfred_inbox, undefined)
  }),
  'aviso automático (pagamento…) vira recado para o Alfred, sem falar com a cliente': () => comMeta(async env => {
    const b = base('alfred', { etapa: 'conferindo', dados: {} })
    assert.deepEqual(await falarComCliente(falso(b), 'T', 'C', 'pago_ok', 'pago'), { ok: true })
    assert.equal(env.length, 0)
    assert.match(String(b.alfred_inbox[0].conteudo_texto), /^\[AVISO DO SISTEMA/)
    assert.equal(b.estudio_contatos[0].etapa, 'pago')
  }),
  'na conversa da Ana o mesmo aviso continua saindo para a cliente': () => comMeta(async env => {
    const b = base('ana', { etapa: 'conferindo', dados: {} })
    await falarComCliente(falso(b), 'T', 'C', 'pago_ok', 'pago')
    assert.equal(env.length, 1); assert.equal(b.alfred_inbox, undefined)
  }),
  'outbox: envia, marca enviada_em, registra como Alfred e não manda de novo': () => comMeta(async env => {
    const b: Banco = { ...base('alfred'), alfred_outbox: [fila({})] }, a = falso(b)
    assert.deepEqual(await enviarFilaDoAlfred(a), { enviadas: 1, erros: 0 })
    assert.deepEqual(await enviarFilaDoAlfred(a), { enviadas: 0, erros: 0 })
    assert.equal(env.length, 1); assert.ok(b.alfred_outbox[0].enviada_em); assert.equal(b.alfred_outbox[0].erro, null)
    assert.equal(b.estudio_mensagens[0].autor, 'alfred')
  }),
  'duas rodadas ao mesmo tempo: a cliente recebe uma vez só': () => comMeta(async env => {
    const b: Banco = { ...base('alfred'), alfred_outbox: [fila({})] }, a = falso(b)
    await Promise.all([enviarFilaDoAlfred(a), enviarFilaDoAlfred(a)])
    assert.equal(env.length, 1)
  }),
  'outbox: áudio OGG sai como mensagem de voz; mp3 como áudio comum': () => comMeta(async env => {
    const b: Banco = { ...base('alfred'), alfred_outbox: [fila({ tipo: 'audio', conteudo_texto: null, media_path: 'alfred/r1.ogg' }), fila({ id: 'L2', tipo: 'audio', media_path: 'estudio-clientes/alfred/r2.mp3' })] }
    assert.equal((await enviarFilaDoAlfred(falso(b))).enviadas, 2)
    assert.deepEqual(env[0].audio, { id: 'MID', voice: true })
    assert.deepEqual(env[1].audio, { link: 'https://x/alfred/r2.mp3' })
  }),
  'outbox: motivo da falha fica em erro (fora do Alfred, janela fechada, áudio sumido, recusa da Meta, vazia)': async () => {
    const casos: [Banco, Linha, RegExp, string?][] = [
      [base('ana'), {}, /não está com o Alfred/], [base('alfred'), { wa_id: '5511888' }, /não está com o Alfred/],
      [base('alfred', { janela_ate: em(-1) }), {}, /24 h/], [base('alfred'), { tipo: 'audio', media_path: 'nao-existe.ogg' }, /não encontrado/],
      [base('alfred'), {}, /recusou/, 'recusou'], [base('alfred'), { conteudo_texto: ' ' }, /vazio/],
    ]
    for (const [b, l, motivo, falha] of casos) await comMeta(async env => {
      b.alfred_outbox = [fila(l)]
      assert.deepEqual(await enviarFilaDoAlfred(falso(b)), { enviadas: 0, erros: 1 })
      assert.match(String(b.alfred_outbox[0].erro), motivo); assert.equal(b.alfred_outbox[0].enviada_em, null)
      if (!falha) assert.equal(env.length, 0)
    }, falha)
  },
  'envio interrompido no meio vira erro (nunca duplica)': () => comMeta(async env => {
    const b: Banco = { ...base('alfred'), alfred_outbox: [fila({ iniciada_em: em(-10) })] }
    await enviarFilaDoAlfred(falso(b))
    assert.match(String(b.alfred_outbox[0].erro), /interrompido/); assert.equal(env.length, 0)
  }),
  'tipos da inbox e validação': () => {
    assert.equal(tipoParaInbox('video'), 'outro'); assert.equal(tipoParaInbox('imagem'), 'imagem')
    assert.equal(erroDaLinha({ tipo: 'texto', conteudo_texto: 'oi', media_path: null }), null)
    assert.ok(erroDaLinha({ tipo: 'video', conteudo_texto: null, media_path: 'x' }))
    assert.ok(ehVoz('a/b.OGG') && !ehVoz('a/b.mp3'))
  },
  'segurança: tabelas fechadas para anon/logado, rota com segredo, token fora do SQL': () => {
    const sql = ler('supabase/migrations/20261227000000_estudio_ia_alfred.sql')
    assert.match(sql, /REVOKE ALL ON alfred_inbox, alfred_outbox FROM anon, authenticated/)
    assert.match(sql, /ALTER TABLE alfred_inbox\s+ENABLE ROW LEVEL SECURITY/); assert.match(sql, /ALTER TABLE alfred_outbox ENABLE ROW LEVEL SECURITY/)
    assert.doesNotMatch(sql, /CREATE POLICY|access_token/i)
    assert.match(ler('src/app/api/cron/alfred-outbox/route.ts'), /timingSafeEqual[\s\S]*evaluateCronAuth/)
  },
}

;(async () => {
  let ok = 0
  const nomes = Object.keys(tests)
  for (const n of nomes) { try { await tests[n](); ok++ } catch (e) { console.error(`✗ ${n}\n`, e) } }
  console.log(`${ok}/${nomes.length} testes passaram`)
  if (ok !== nomes.length) process.exit(1)
})()
