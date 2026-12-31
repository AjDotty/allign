// Worked out from the tags already made, so the tagger does nothing extra:
// who received each pass, assists and each team's share of possessions.
// These are estimates. When the tags don't say, nothing is credited.
//
// Self-contained (relative imports only) so node:test can run it directly.

import type { TagEvent } from './types.ts'

/** A teammate's next touch within this many seconds counts as receiving the pass. */
export const RECEIVE_WINDOW = 8
/** Longest gap between the assisting pass and the goal. */
export const ASSIST_WINDOW = 10

const GOAL = 'VEI Context: Is Goal'
const PASS = /^(pass|key pass|cross|assist)$/i
const FINISH = /^(shot|shots|header)$/i
const DEFENSIVE = /^(tackles?|interceptions?|clearances?|block)$/i
const NOT_A_TOUCH = /^(fouls?|kick off)$/i

export type Link = { from: string; to: string; team: string; count: number }
export type Derived = {
  links: Link[]
  assists: { player: string; team: string; count: number }[]
  possessions: { team: string; count: number }[]
  completedPasses: number
  passesWithReceiver: number
}

const who = (e: TagEvent) => e.player_id ?? e.player

export function derive(events: TagEvent[]): Derived {
  // Kick-offs and fouls aren't touches; a failed tackle or interception never got the ball.
  const touches = events
    .filter(e => e.team && !NOT_A_TOUCH.test(e.action) && !(DEFENSIVE.test(e.action) && e.success === false))
    .sort((a, b) => a.t - b.t)

  const links = new Map<string, Link>()
  const assists = new Map<string, { player: string; team: string; count: number }>()
  const possessions = new Map<string, number>()
  let completedPasses = 0
  let passesWithReceiver = 0
  let holder: string | null = null

  touches.forEach((e, i) => {
    const team = e.team!
    if (team !== holder) {
      possessions.set(team, (possessions.get(team) ?? 0) + 1)
      holder = team
    }
    // A failed pass ends the spell, even if the same team gets the ball back.
    if (PASS.test(e.action) && e.success === false) holder = null

    if (PASS.test(e.action) && e.success === true) {
      completedPasses++
      const next = touches[i + 1]
      const from = who(e)
      const to = next ? who(next) : null
      if (from && to && next.team === team && to !== from && next.t - e.t <= RECEIVE_WINDOW) {
        passesWithReceiver++
        const key = `${team}|${from}|${to}`
        const link = links.get(key) ?? { from, to, team, count: 0 }
        link.count++
        links.set(key, link)
      }
    }

    // Assist: the scorer's team-mate's completed pass, with only the scorer's touches after it.
    const scorer = who(e)
    if (FINISH.test(e.action) && e.labels.includes(GOAL) && scorer) {
      for (let j = i - 1; j >= 0; j--) {
        const p = touches[j]
        if (p.team !== team || e.t - p.t > ASSIST_WINDOW) break
        const passer = who(p)
        if (passer === scorer) continue
        if (passer && PASS.test(p.action) && p.success === true) {
          const a = assists.get(`${team}|${passer}`) ?? { player: passer, team, count: 0 }
          a.count++
          assists.set(`${team}|${passer}`, a)
        }
        break
      }
    }
  })

  const desc = (a: { count: number }, b: { count: number }) => b.count - a.count
  return {
    links: [...links.values()].sort(desc),
    assists: [...assists.values()].sort(desc),
    possessions: [...possessions].map(([team, count]) => ({ team, count })).sort(desc),
    completedPasses,
    passesWithReceiver,
  }
}
