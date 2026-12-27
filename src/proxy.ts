import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

// '/quiz' (landing de venda) e o checkout são EXATOS de propósito: um prefixo
// '/quiz' deixaria '/quiz-editor/…' público.
const PUBLIC_ROUTES = new Set(['/login', '/register', '/onboarding', '/quiz', '/api/checkout/quiz',
  // PWA: o navegador busca o manifest SEM cookie — com login no meio a instalação quebra.
  '/manifest.webmanifest', '/sw-estudio.js'])
const PUBLIC_PREFIXES = [
  // Estúdio IA: vitrine pública do catálogo (só leitura, só temas/poses ativos).
  '/estudio/catalogo',
  '/api/webhooks',
  '/api/funnels',
  '/api/queue/process',
  // Cron do Gestor de Tráfego: chamado sem sessão, protegido por CRON_SECRET.
  '/api/trafego/sync',
  // Cron dos Conteúdos Instagram: sem sessão, protegido por CRON_SECRET.
  '/api/cron/publicar-instagram',
  // Cobranças da Ana (Estúdio IA): sem sessão, protegida pelo segredo do pg_cron.
  '/api/cron/estudio-cobrancas', '/api/cron/estudio-producao', '/api/cron/estudio-supervisor',
  // Respostas do Alfred: sem sessão, protegida pelo mesmo segredo do pg_cron.
  '/api/cron/alfred-outbox',
  '/api/agents/meetings/remind',
  '/privacidade',
  '/api/track',
  '/api/quiz',
  // Portal do cliente: público, protegido por token + senha.
  '/api/portal',
  '/ql/',
  '/api/pages/',
  '/api/agents/public/',
  '/p/',
  '/f/',
  '/pg/',
  '/a/',
  '/_next',
  '/favicon.ico',
]

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  if (!user && !PUBLIC_ROUTES.has(pathname)) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/funnels', request.url))
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
