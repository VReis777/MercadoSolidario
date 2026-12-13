import { useEffect, useState } from 'react'
import { Box, Card, CardContent, Chip, Container, Stack, Typography } from '@mui/material'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun'
import DirectionsWalkIcon from '@mui/icons-material/DirectionsWalk'
import runnersData from '../data/raceRunners.json'

interface RaceResults {
  updatedAt: string
  arrivals: Record<string, number[]>
}

interface Placed {
  bib: number
  position: number
  name: string
  gender: string | null
}

const MEDALS = ['🥇', '🥈', '🥉']

function ColocadosPage() {
  const [results, setResults] = useState<RaceResults | null>(null)

  useEffect(() => {
    let alive = true
    const load = () => {
      fetch(`/raceResults.json?t=${Date.now()}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (alive && d) setResults(d) })
        .catch(() => {})
    }
    load()
    const t = setInterval(load, 20000)
    return () => { alive = false; clearInterval(t) }
  }, [])

  const resolve = (bib: number): Placed | null => {
    const r = runnersData.runners.find(x => x.bib === bib || x.position === bib)
    if (!r) return null
    return { bib: r.bib, position: 0, name: r.name, gender: r.gender }
  }

  const placementsFor = (modality: string): Placed[] => {
    if (!results?.arrivals?.[modality]) return []
    return results.arrivals[modality]
      .map((bib, i) => {
        const r = resolve(bib)
        return r ? { ...r, position: i + 1 } : null
      })
      .filter((x): x is Placed => x !== null)
  }

  const RankRow = ({ p, highlight }: { p: Placed; highlight?: boolean }) => (
    <Box
      sx={{
        display: 'flex', alignItems: 'center', gap: 1.5,
        py: 1.2, px: 2, borderRadius: 2, mb: 0.5,
        bgcolor: highlight ? '#e3f2fd' : 'action.hover',
      }}
    >
      <Typography sx={{ fontSize: 26, width: 44, textAlign: 'center', fontWeight: 900 }}>
        {p.position <= 3 ? MEDALS[p.position - 1] : `${p.position}º`}
      </Typography>
      <Box sx={{ flex: 1 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 18, color: highlight ? '#0a1f44' : 'text.primary' }}>{p.name}</Typography>
        <Typography variant="caption" color={highlight ? '#0a1f44' : 'text.secondary'} sx={{ opacity: highlight ? 0.8 : 1 }}>Nº {p.bib}</Typography>
      </Box>
      {p.gender && (
        <Chip size="small" label={p.gender === 'M' ? 'MASC' : 'FEM'}
          color="info" variant="outlined" />
      )}
    </Box>
  )

  const Top5Card = ({ title, list, color }: { title: string; list: Placed[]; color: string }) => (
    <Card sx={{ flex: 1, minWidth: 280, borderTop: 4, borderColor: color }}>
      <CardContent>
        <Typography variant="h6" fontWeight={900} sx={{ mb: 1.5, color: 'text.primary' }}>
          {title}
        </Typography>
        {list.slice(0, 5).map(p => (
          <RankRow key={p.bib} p={p} highlight={p.position <= 3} />
        ))}
        {list.length === 0 && (
          <Typography color="text.secondary" textAlign="center" sx={{ py: 3 }}>
            Aguardando chegadas...
          </Typography>
        )}
      </CardContent>
    </Card>
  )

  const geral7 = placementsFor('7KM')
  const masc7 = geral7.filter(p => p.gender === 'M')
  const fem7 = geral7.filter(p => p.gender === 'F')
  const geral3 = placementsFor('3KM')

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 4 }}>
      <Container maxWidth="lg">
        <Box sx={{ textAlign: 'center', mb: 4 }}>
          <EmojiEventsIcon sx={{ fontSize: 64, color: 'primary.main' }} />
          <Typography variant="h3" fontWeight={900}>
            COLOCADOS
          </Typography>
          <Typography variant="h6" color="text.secondary" fontWeight={600}>
            MERCADO SOLIDÁRIO RUN — 13/12/2026
          </Typography>
          {results?.updatedAt && (
            <Typography variant="caption" color="text.secondary">
              Atualizado em {new Date(results.updatedAt).toLocaleString('pt-BR')}
            </Typography>
          )}
        </Box>

        {/* 7 KM */}
        <Card sx={{ mb: 4, border: 2, borderColor: '#0d47a1' }}>
          <CardContent>
            <Typography variant="h5" fontWeight={900} sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, color: 'text.primary' }}>
              <DirectionsRunIcon /> 7 KM — CORRIDA
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
              <Top5Card title="🏆 GERAL" list={geral7} color="#0d47a1" />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <Top5Card title="MASCULINO — Premiados" list={masc7.map((p, i) => ({ ...p, position: i + 1 }))} color="#1565c0" />
              <Top5Card title="FEMININO — Premiadas" list={fem7.map((p, i) => ({ ...p, position: i + 1 }))} color="#42a5f5" />
            </Stack>
            {geral7.length > 5 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
                Classificação parcial — {geral7.length} chegadas registradas até o momento.
              </Typography>
            )}
          </CardContent>
        </Card>

        {/* 3 KM */}
        <Card sx={{ mb: 4, border: 2, borderColor: '#1565c0' }}>
          <CardContent>
            <Typography variant="h5" fontWeight={900} sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, color: 'text.primary' }}>
              <DirectionsWalkIcon /> 3 KM — CAMINHADA
            </Typography>
            <Stack spacing={0.5}>
              {geral3.map(p => <RankRow key={p.bib} p={p} highlight={p.position <= 3} />)}
              {geral3.length === 0 && (
                <Typography color="text.secondary" textAlign="center" sx={{ py: 3 }}>
                  Aguardando chegadas...
                </Typography>
              )}
            </Stack>
          </CardContent>
        </Card>

        <Typography variant="caption" color="text.secondary" textAlign="center" display="block">
          Mercado Solidário — diferença que multiplica vidas ❤️
        </Typography>
      </Container>
    </Box>
  )
}

export default ColocadosPage
