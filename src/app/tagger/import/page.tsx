import ImportClient from './ImportClient'
import { loadTaggerData } from '../_data'

export const metadata = { title: 'Import tags · Allign' }

export default async function ImportLivetagPage({ searchParams }: { searchParams: Promise<{ match?: string }> }) {
  const { match } = await searchParams
  const { matches, venues, orgName, setupError } = await loadTaggerData()
  const initialMatchId = match && matches.some(m => m.id === match) ? match : null
  return <ImportClient matches={matches} venues={venues} orgName={orgName} initialMatchId={initialMatchId} setupError={setupError} />
}
