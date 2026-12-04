import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * Email confirmation / magic links land here with ?code=… (PKCE). Exchange it for a session,
 * then continue to `next` (same-site paths only).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const code = url.searchParams.get('code')
  const nextParam = url.searchParams.get('next') ?? '/'
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/'

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      const fail = url.clone()
      fail.pathname = next.startsWith('/join/') ? next : '/login'
      fail.search = `?error=${encodeURIComponent(error.message)}`
      return NextResponse.redirect(fail)
    }
  }
  const dest = url.clone()
  const [path, query] = next.split('?')
  dest.pathname = path
  dest.search = query ? `?${query}` : ''
  return NextResponse.redirect(dest)
}
