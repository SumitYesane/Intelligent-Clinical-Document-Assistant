import type { SourceCitation } from '../types'

interface SourceCitationsProps {
  sources: SourceCitation[]
}

export function SourceCitations({ sources }: SourceCitationsProps) {
  const uniqueFileNames = Array.from(
    new Set(
      sources
        .map((source) => source.filename?.trim())
        .filter((filename): filename is string => Boolean(filename)),
    ),
  )

  if (uniqueFileNames.length === 0) {
    return null
  }

  const sourceCountLabel =
    uniqueFileNames.length === 1
      ? '1 file used'
      : `${uniqueFileNames.length} files used`

  return (
    <section className="citation-group" aria-label="Sources used">
      <div className="citation-inline" tabIndex={0}>
        <span className="citation-inline-label">Sources used:</span>
        <span className="citation-inline-count">{sourceCountLabel}</span>

        <div className="citation-tooltip" role="tooltip">
          {uniqueFileNames.map((fileName) => (
            <div key={fileName} className="citation-tooltip-item">
              {fileName}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
