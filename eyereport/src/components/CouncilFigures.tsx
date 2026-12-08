import type { Council } from '@/lib/councils'
import { FACT_LABELS, describePeriod, formatDate, formatFact, isDated, type FactKind } from '@/lib/council-facts'
import { councilFigures, type ShownFact } from '@/lib/council-facts-data'

function Source({ kind, f }: { kind: FactKind; f: ShownFact }) {
  const dated = isDated(kind, f)
  return (
    <span className="fact-source">
      {kind === 'allocation' ? `Paid for ${describePeriod(f.period)} · ` : `As of ${formatDate(f.asOf)} · `}
      Source:{' '}
      {f.sourceUrl ? (
        <a href={f.sourceUrl} rel="noopener noreferrer nofollow" target="_blank">
          {f.source}
        </a>
      ) : (
        f.source
      )}
      {dated && <span className="fact-dated"> · May be out of date</span>}
    </span>
  )
}

/**
 * A council's figures (SRS FR-15, D41): chairman, population and federal allocations. Each shows its source and the
 * date it was true; older figures say they may be out of date.
 */
export async function CouncilFigures({ council }: { council: Council }) {
  const { chairman, population, allocations } = await councilFigures(council.state, council.slug)
  const latest = allocations[0]
  if (!chairman && !population && !latest) {
    return (
      <p className="field-hint" data-testid="council-figures-empty">
        Figures for {council.name} (chairman, population, federal allocations) will appear here once our editors have checked them against official
        sources.
      </p>
    )
  }
  return (
    <section className="council-figures" aria-label={`About ${council.name}`} data-testid="council-figures">
      <dl className="details">
        {chairman && (
          <div>
            <dt>{FACT_LABELS.chairman}</dt>
            <dd>
              <span data-testid="fact-chairman">{chairman.value}</span>
              <Source kind="chairman" f={chairman} />
            </dd>
          </div>
        )}
        {population && (
          <div>
            <dt>{FACT_LABELS.population}</dt>
            <dd>
              <span data-testid="fact-population">{formatFact('population', population.value)}</span>
              <Source kind="population" f={population} />
            </dd>
          </div>
        )}
        {latest && (
          <div>
            <dt>{FACT_LABELS.allocation}</dt>
            <dd>
              <span data-testid="fact-allocation">{formatFact('allocation', latest.value)}</span>
              <Source kind="allocation" f={latest} />
              {allocations.length > 1 && (
                <details className="fact-more">
                  <summary>Earlier months</summary>
                  <table className="rank-table">
                    <tbody>
                      {allocations.map((a) => (
                        <tr key={a.id}>
                          <td>{describePeriod(a.period)}</td>
                          <td>{formatFact('allocation', a.value)}</td>
                          <td className="sub">
                            {a.sourceUrl ? (
                              <a href={a.sourceUrl} rel="noopener noreferrer nofollow" target="_blank">
                                {a.source}
                              </a>
                            ) : (
                              a.source
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
}
