// ============================================================================
// Cron — envia as respostas do Alfred (alfred_outbox) pelo WhatsApp do estúdio
// ----------------------------------------------------------------------------
// Chamado pelo pg_cron do Supabase a cada 1 min, só quando há fila (migration
// 20261227000000), com o header x-funilpro-cron — mesmo segredo dos outros
// crons. Reserva: Bearer CRON_SECRET (evaluateCronAuth). O Alfred não chama
// esta rota: ele só escreve na tabela.
// ============================================================================
import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { CRON_UNAUTHORIZED_BODY, evaluateCronAuth, logCronAuth } from '@/lib/security/cron-auth'
import { enviarFilaDoAlfred } from '@/lib/estudio/alfred'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function segredoDoBancoConfere(request: Request): Promise<boolean> {
  const recebido = request.headers.get('x-funilpro-cron')
  if (!recebido) return false
  const { data } = await createAdminClient().from('platform_settings').select('value').eq('key', 'conteudos_cron_secret').maybeSingle()
  const esperado = data?.value ?? ''
  if (!esperado || esperado.length !== recebido.length) return false
  return timingSafeEqual(Buffer.from(esperado), Buffer.from(recebido))
}

async function executar(request: Request) {
  if (!(await segredoDoBancoConfere(request))) {
    const auth = evaluateCronAuth(request)
    // Rota nova: sempre exige segredo, mesmo com CRON_AUTH_ENFORCE desligado (modo de transição dos crons antigos).
    if (auth.mode !== 'authenticated') { logCronAuth(auth, request, 401); return NextResponse.json(CRON_UNAUTHORIZED_BODY, { status: 401 }) }
    logCronAuth(auth, request, 200)
  }
  try {
    return NextResponse.json({ success: true, ...(await enviarFilaDoAlfred(createAdminClient())) })
  } catch (err) {
    console.error('[cron/alfred-outbox]', String(err).slice(0, 300))
    return NextResponse.json({ success: false, error: 'falhou' }, { status: 500 })
  }
}

export async function GET(request: Request) { return executar(request) }
export async function POST(request: Request) { return executar(request) }
