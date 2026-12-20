import { useEffect, useState } from 'react'
import { AudioPlayer } from './Player'
import { Card, Empty } from './ui'

const title = (file: string) => file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')

/** Listen to every track in ~/.reelcraft/music before picking a mood for a project. */
export function MusicPage() {
  const [moods, setMoods] = useState<Record<string, string[]>>()

  useEffect(() => {
    fetch('/api/v1/music/tracks')
      .then((r) => r.json())
      .then(setMoods)
  }, [])

  const entries = Object.entries(moods ?? {})
  return (
    <>
      <h1 className="text-2xl font-bold">Music</h1>
      {moods && entries.length === 0 && (
        <Empty>No tracks yet. Drop files in ~/.reelcraft/music/&lt;mood&gt;/.</Empty>
      )}
      {entries.map(([mood, files]) => (
        <Card key={mood} id={`mood-${mood}`} title={mood}>
          <ul className="space-y-4">
            {files.map((f) => (
              <li key={f}>
                <div className="mb-1 text-sm font-medium capitalize">{title(f)}</div>
                <AudioPlayer
                  src={`/api/v1/music/${encodeURIComponent(mood)}/${encodeURIComponent(f)}`}
                  label={title(f)}
                  preload="none"
                />
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  )
}
