import TaggerApp from './_components/TaggerApp'
import { loadTaggerData } from './_data'

export const metadata = { title: 'Tagger · Allign' }

export default async function TaggerPage({ searchParams }: { searchParams: Promise<{ match?: string; tab?: string }> }) {
  const { match, tab } = await searchParams
  const data = await loadTaggerData()
  const initialMatchId = match && data.matches.some(m => m.id === match) ? match : null

  return (
    <TaggerApp
      matches={data.matches}
      venues={data.venues}
      orgName={data.orgName}
      organisationId={data.organisationId}
      roster={data.roster}
      clubTemplate={data.template}
      features={data.features}
      initialMatchId={initialMatchId}
      setupError={data.setupError}
      role={data.role}
      initialTab={tab === 'review' || tab === 'charts' ? tab : 'tag'}
    />
  )
}
