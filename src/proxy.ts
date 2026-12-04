import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const protectedPaths = ['/training', '/dashboard', '/performance', '/reporting', '/tagger', '/team']
const authPaths = ['/login', '/signup']

// Taggers get Matches, Players and the Tagger only; these pages send them back to the tagger.
const TAGGER_BLOCKED: RegExp[] = [
  /^\/$/,
  /^\/(training|reporting|team|dashboard)(\/|$)/,
  /^\/performance\/matches\/new(\/|$)/,
  /^\/performance\/matches\/[^/]+\/(grade|import)(\/|$)/,
  /^\/performance\/players\/[^/]+\/parent(\/|$)/,
  /^\/api\/reporting(\/|$)/,
]

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: use getUser(), never getSession()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  const isProtected = protectedPaths.some((p) => pathname.startsWith(p))
  const isAuthOnly = authPaths.some((p) => pathname.startsWith(p))

  if (isProtected && !user) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (isAuthOnly && user) {
    const url = request.nextUrl.clone()
    url.pathname = '/training/sessions'
    return NextResponse.redirect(url)
  }

  if (user && TAGGER_BLOCKED.some(re => re.test(pathname))) {
    const { data: role } = await supabase.rpc('my_role') // null before the workspaces migration
    if (role === 'tagger') {
      if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not available to taggers' }, { status: 403 })
      const url = request.nextUrl.clone()
      url.pathname = '/tagger'
      url.search = ''
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico).*)'],
}
