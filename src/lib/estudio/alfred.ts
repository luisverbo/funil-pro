// ============================================================================
// Estúdio IA — ponte do WhatsApp para o Alfred (atendente externo)
// ----------------------------------------------------------------------------
// Conversa com atendente = 'alfred': a Ana fica muda, o que a cliente manda é
// copiado em alfred_inbox e o que o Alfred escreve em alfred_outbox sai pela
// Cloud API daqui (o token nunca sai do servidor). O Alfred só fala com o
// Supabase; não existe endpoint público para ele.
// ============================================================================
import type { SupabaseClient } from '@supabase/supabase-js'
import { enviarMidiaCloud, enviarTextoCloud } from '@/lib/whatsapp-cloud'
import { BUCKET_CLIENTES } from './catalogo'
import { previaDaMensagem } from './chat'
import { enviarVoz } from './envio'
import { linkAssinado } from './midia'
import { dentroDaJanela, limparErro } from './whatsapp'

export type TipoInbox = 'texto' | 'audio' | 'imagem' | 'documento' | 'outro'

/** Vocabulário do histórico → o combinado com o Alfred. */
export function tipoParaInbox(tipo: string): TipoInbox {
  return tipo === 'texto' || tipo === 'audio' || tipo === 'imagem' || tipo === 'documento' ? tipo : 'outro'
}

/** Copia a mensagem da cliente. Mensagem repetida pela Meta não dobra (wamid único). */
export async function copiarParaAlfred(admin: SupabaseClient, m: {
  wa_id: string; nome: string | null; tipo: string; texto: string | null; media_path: string | null; wamid: string | null
}): Promise<void> {
  const { error } = await admin.from('alfred_inbox').insert({
    wa_id: m.wa_id, cliente_nome: m.nome, tipo: tipoParaInbox(m.tipo), conteudo_texto: m.texto, media_path: m.media_path, wamid: m.wamid,
  })
  if (error && error.code !== '23505') console.error('[alfred] mensagem não copiada para a inbox:', error.message)
}

/** Aviso automático que a Ana daria (pagamento, atraso…): vai para o Alfred, não para a cliente. */
export async function avisarAlfred(admin: SupabaseClient, c: { wa_id: string; nome?: string | null }, aviso: string): Promise<void> {
  await copiarParaAlfred(admin, { wa_id: c.wa_id, nome: c.nome ?? null, tipo: 'outro', texto: `[AVISO DO SISTEMA, não é mensagem da cliente] ${aviso}`, media_path: null, wamid: null })
}

export interface LinhaOutbox { id: string; wa_id: string; tipo: string; conteudo_texto: string | null; media_path: string | null; criado_em: string }

/** Problema na própria linha (antes de gastar chamada na Meta), ou null. */
export function erroDaLinha(l: Pick<LinhaOutbox, 'tipo' | 'conteudo_texto' | 'media_path'>): string | null {
  if (l.tipo === 'texto') {
    const t = (l.conteudo_texto ?? '').trim()
    return !t ? 'conteudo_texto vazio' : t.length > 4096 ? 'texto longo demais (máx. 4096)' : null
  }
  if (l.tipo === 'audio') return (l.media_path ?? '').trim() ? null : 'media_path vazio (suba o áudio no bucket estudio-clientes)'
  return `tipo não aceito: ${l.tipo}`
}

/** Só OGG/Opus vira mensagem de voz; mp3/m4a vão como arquivo de áudio. */
export const ehVoz = (path: string) => /\.(ogg|oga|opus)$/i.test(path)

const TRAVA_PRESA_MS = 5 * 60e3
const LOTE = 30

/**
 * Manda o que está na fila, na ordem. Cada linha é "pega" uma vez só
 * (iniciada_em): se o servidor cair no meio do envio, ela vira erro em vez de
 * sair duplicada para a cliente.
 */
export async function enviarFilaDoAlfred(admin: SupabaseClient, agora: Date = new Date(), orcamentoMs = 45e3): Promise<{ enviadas: number; erros: number }> {
  const inicio = Date.now()
  await admin.from('alfred_outbox').update({ erro: 'o envio foi interrompido no meio: confira na conversa se chegou antes de mandar de novo' })
    .is('enviada_em', null).is('erro', null).lt('iniciada_em', new Date(agora.getTime() - TRAVA_PRESA_MS).toISOString())

  const { data, error } = await admin.from('alfred_outbox').select('id, wa_id, tipo, conteudo_texto, media_path, criado_em')
    .is('enviada_em', null).is('erro', null).is('iniciada_em', null).order('criado_em', { ascending: true }).limit(LOTE)
  if (error) throw new Error(error.message)

  let enviadas = 0, erros = 0
  for (const l of (data ?? []) as LinhaOutbox[]) {
    if (Date.now() - inicio > orcamentoMs) break   // o resto sai no próximo minuto
    const { data: minha } = await admin.from('alfred_outbox').update({ iniciada_em: new Date().toISOString() })
      .eq('id', l.id).is('iniciada_em', null).is('enviada_em', null).select('id').maybeSingle()
    if (!minha) continue   // outra execução pegou
    const r = await enviarLinha(admin, l).catch(err => ({ ok: false as const, erro: String(err instanceof Error ? err.message : err) }))
    if (r.ok) { enviadas++; await admin.from('alfred_outbox').update({ enviada_em: new Date().toISOString() }).eq('id', l.id) }
    else { erros++; await admin.from('alfred_outbox').update({ erro: limparErro(r.erro || 'falhou').slice(0, 500) }).eq('id', l.id) }
  }
  return { enviadas, erros }
}

async function enviarLinha(admin: SupabaseClient, l: LinhaOutbox): Promise<{ ok: boolean; erro?: string }> {
  const invalida = erroDaLinha(l)
  if (invalida) return { ok: false, erro: invalida }

  // Só fala com quem está com o Alfred: nunca atropela a Ana/o Luís nem escreve para número solto.
  const { data: contatos } = await admin.from('estudio_contatos').select('id, tenant_id, wa_id, janela_ate')
    .eq('wa_id', l.wa_id.replace(/\D/g, '')).eq('atendente', 'alfred').limit(1)
  const c = contatos?.[0] as { id: string; tenant_id: string; wa_id: string; janela_ate: string | null } | undefined
  if (!c) return { ok: false, erro: 'esta conversa não está com o Alfred (atendente)' }
  if (!dentroDaJanela(c.janela_ate)) return { ok: false, erro: 'a janela de 24 h da Meta fechou: a cliente precisa escrever de novo' }

  const { data: cfg } = await admin.from('estudio_config').select('phone_number_id, access_token, ativo').eq('tenant_id', c.tenant_id).maybeSingle()
  if (!cfg?.ativo || !cfg.phone_number_id || !cfg.access_token) return { ok: false, erro: 'número do estúdio desligado ou não conectado' }
  const conta = { phone_number_id: String(cfg.phone_number_id), access_token: String(cfg.access_token) }

  const texto = l.tipo === 'texto' ? l.conteudo_texto!.trim() : (l.conteudo_texto ?? '').trim() || null
  const path = l.tipo === 'audio' ? l.media_path!.trim().replace(/^\/+/, '').replace(new RegExp(`^${BUCKET_CLIENTES}/`), '') : null
  let r: { ok: boolean; wamid?: string | null; erro?: string }
  if (path) {
    const link = await linkAssinado(admin, path, 24 * 3600)
    if (!link) return { ok: false, erro: `áudio não encontrado no bucket ${BUCKET_CLIENTES}: ${path}` }
    r = ehVoz(path)
      ? await enviarVoz(admin, c.tenant_id, conta, c.wa_id, {
          chave: `${BUCKET_CLIENTES}/${path}`, link,
          baixar: async () => { const { data } = await admin.storage.from(BUCKET_CLIENTES).download(path); return data ? { bytes: new Uint8Array(await data.arrayBuffer()), mime: 'audio/ogg' } : null },
        })
      : await enviarMidiaCloud(conta, c.wa_id, 'audio', link)
  } else r = await enviarTextoCloud(conta, c.wa_id, texto!)

  // Aparece no chat do painel como "Alfred" (com os risquinhos de entrega).
  await admin.from('estudio_mensagens').insert({
    tenant_id: c.tenant_id, contato_id: c.id, wamid: r.ok ? r.wamid ?? null : null, direcao: 'saida', autor: 'alfred', tipo: l.tipo, texto,
    media_path: path, media_mime: path ? (ehVoz(path) ? 'audio/ogg' : 'audio/mpeg') : null, status_entrega: r.ok ? 'sent' : 'failed', erro: r.ok ? null : limparErro(r.erro ?? 'falhou').slice(0, 300),
  })
  if (r.ok) await admin.from('estudio_contatos').update({ ultima_msg: previaDaMensagem(l.tipo, texto), ultima_msg_em: new Date().toISOString() }).eq('id', c.id)
  return { ok: r.ok, erro: r.erro }
}
