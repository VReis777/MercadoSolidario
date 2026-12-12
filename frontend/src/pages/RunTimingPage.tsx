import { useEffect, useState, useCallback } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  IconButton,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import TimerIcon from '@mui/icons-material/Timer'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun'
import DirectionsWalkIcon from '@mui/icons-material/DirectionsWalk'
import { useNavigate } from 'react-router-dom'
import runService, { RunArrivalResponse, RunRaceResult } from '../services/runService'
import { getApiErrorMessage } from '../utils/apiError'
import ThemeToggle from '../components/ThemeToggle'

const MEDAL_COLORS = ['#FFD700', '#C0C0C0', '#CD7F32'] // ouro, prata, bronze

function RunTimingPage() {
  const navigate = useNavigate()
  const [bibNumber, setBibNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [starting, setStarting] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [lastArrival, setLastArrival] = useState<RunArrivalResponse | null>(null)
  const [results7k, setResults7k] = useState<RunRaceResult | null>(null)
  const [results3k, setResults3k] = useState<RunRaceResult | null>(null)
  const [showAll7k, setShowAll7k] = useState(false)
  const [showAll3k, setShowAll3k] = useState(false)

  const loadResults = useCallback(async () => {
    try {
      const [r7, r3] = await Promise.all([
        runService.getRaceResults('7KM').catch(() => null),
        runService.getRaceResults('3KM').catch(() => null),
      ])
      if (r7) setResults7k(r7)
      if (r3) setResults3k(r3)
    } catch {
      // silencioso
    }
  }, [])

  useEffect(() => {
    loadResults()
    const interval = setInterval(loadResults, 15000) // atualiza a cada 15s
    return () => clearInterval(interval)
  }, [loadResults])

  const startRace = async (modality: '7KM' | '3KM') => {
    setStarting(modality)
    setError('')
    try {
      const res = await runService.startRace(modality)
      if (modality === '7KM') setResults7k(res)
      else setResults3k(res)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Erro ao iniciar prova'))
    } finally {
      setStarting(null)
    }
  }

  const recordArrival = async () => {
    const num = parseInt(bibNumber)
    if (!num || num <= 0) {
      setError('Digite um número de peito válido')
      return
    }
    setLoading(true)
    setError('')
    setLastArrival(null)
    try {
      const res = await runService.recordArrival(num)
      setLastArrival(res)
      setBibNumber('')
      loadResults()
      setTimeout(() => document.getElementById('bib-input')?.focus(), 100)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Erro ao registrar chegada'))
    } finally {
      setLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') recordArrival()
  }

  const getTopByGender = (arrivals: RunArrivalResponse[], gender: string, count: number) => {
    return arrivals
      .filter(a => a.gender === gender)
      .sort((a, b) => (a.positionInGender || 999) - (b.positionInGender || 999))
      .slice(0, count)
  }

  const getTopOverall = (arrivals: RunArrivalResponse[], count: number) => {
    return arrivals
      .filter(a => a.position != null)
      .sort((a, b) => (a.position || 999) - (b.position || 999))
      .slice(0, count)
  }

  const PodiumCard = ({ title, arrivals, gender }: {
    title: string
    arrivals: RunArrivalResponse[]
    gender?: string
  }) => (
    <Card variant="outlined" sx={{ mb: 2 }}>
      <CardContent>
        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
          {title}
          {gender === 'M' && <DirectionsRunIcon fontSize="small" color="primary" />}
          {gender === 'F' && <DirectionsWalkIcon fontSize="small" color="secondary" />}
        </Typography>
        {arrivals.length === 0 ? (
          <Typography variant="body2" color="text.secondary">Nenhum ainda</Typography>
        ) : (
          <Stack spacing={0.5}>
            {arrivals.map((a, i) => (
              <Box
                key={a.id}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  p: 1,
                  borderRadius: 1,
                  bgcolor: i < 3 ? `${MEDAL_COLORS[i]}20` : 'transparent',
                  border: i < 3 ? `2px solid ${MEDAL_COLORS[i]}` : '1px solid',
                  borderColor: i < 3 ? MEDAL_COLORS[i] : 'divider',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography fontWeight={900} sx={{ fontSize: 18, color: MEDAL_COLORS[i] || 'text.primary', minWidth: 30 }}>
                    {i + 1}º
                  </Typography>
                  <Box>
                    <Typography fontWeight={700} fontSize={14}>{a.fullName}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Nº {a.bibNumber}
                    </Typography>
                  </Box>
                </Box>
                <Typography fontWeight={700} fontFamily="monospace" fontSize={16}>
                  {a.timeElapsed}
                </Typography>
              </Box>
            ))}
          </Stack>
        )}
      </CardContent>
    </Card>
  )

  const ResultsTable = ({ title, result, showAll, setShowAll }: {
    title: string
    result: RunRaceResult | null
    showAll: boolean
    setShowAll: (v: boolean) => void
  }) => (
    <Card sx={{ mb: 2 }}>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h6" fontWeight={700}>
            {title} {result?.started && result.startTime && (
              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                largada: {new Date(result.startTime).toLocaleTimeString('pt-BR')}
              </Typography>
            )}
          </Typography>
          <Button size="small" variant="outlined" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Menos' : `Todos (${result?.arrivals.length || 0})`}
          </Button>
        </Stack>

        {result && result.arrivals.length > 0 ? (
          <Stack spacing={0.5} sx={{ maxHeight: showAll ? 400 : 300, overflow: 'auto' }}>
            {result.arrivals.slice(0, showAll ? 200 : 15).map((a, i) => (
              <Box
                key={a.id}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  p: 1,
                  borderRadius: 1,
                  bgcolor: i === 0 ? 'warning.light' : i < 3 ? 'action.hover' : 'transparent',
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1 }}>
                  <Typography fontWeight={700} sx={{ minWidth: 35, color: i < 3 ? 'warning.dark' : 'text.primary' }}>
                    {a.position}º
                  </Typography>
                  <Typography fontWeight={600} fontSize={14} sx={{ flex: 1 }}>
                    {a.fullName}
                  </Typography>
                  <Chip
                    label={a.gender === 'M' ? 'Masc' : a.gender === 'F' ? 'Fem' : '—'}
                    size="small"
                    variant="outlined"
                    sx={{ minWidth: 55 }}
                  />
                </Box>
                <Typography fontWeight={700} fontFamily="monospace" fontSize={14} sx={{ ml: 1 }}>
                  {a.timeElapsed}
                </Typography>
              </Box>
            ))}
          </Stack>
        ) : (
          <Typography color="text.secondary" textAlign="center" sx={{ py: 3 }}>
            {result?.started ? 'Nenhuma chegada registrada ainda' : 'Prova não iniciada'}
          </Typography>
        )}
      </CardContent>
    </Card>
  )

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5 }}>
      <Box sx={{ bgcolor: 'primary.main', color: 'white' }}>
        <Toolbar>
          <IconButton color="inherit" onClick={() => navigate('/modulos')} aria-label="Voltar">
            <ArrowBackIcon />
          </IconButton>
          <TimerIcon sx={{ mr: 1 }} />
          <Typography variant="h6" sx={{ flexGrow: 1 }}>Cronômetro — Chegadas</Typography>
          <ThemeToggle />
        </Toolbar>
      </Box>

      <Container maxWidth="md" sx={{ mt: 3 }}>
        {/* Botões de largada */}
        <Card sx={{ mb: 3, bgcolor: 'primary.main', color: 'white' }}>
          <CardContent>
            <Typography variant="h6" fontWeight={700} gutterBottom textAlign="center">
              INICIAR PROVAS
            </Typography>
            <Stack direction="row" gap={2} sx={{ mt: 2 }}>
              <Button
                variant="contained"
                size="large"
                fullWidth
                startIcon={<DirectionsRunIcon />}
                onClick={() => startRace('7KM')}
                disabled={starting !== null}
                sx={{
                  bgcolor: 'success.main',
                  '&:hover': { bgcolor: 'success.dark' },
                  fontWeight: 800,
                  fontSize: 16,
                  py: 2,
                }}
              >
                {starting === '7KM' ? 'Iniciando...' : results7k?.started ? `7KM ✓ ${new Date(results7k.startTime!).toLocaleTimeString('pt-BR')}` : 'INICIAR 7 KM'}
              </Button>
              <Button
                variant="contained"
                size="large"
                fullWidth
                startIcon={<DirectionsWalkIcon />}
                onClick={() => startRace('3KM')}
                disabled={starting !== null}
                sx={{
                  bgcolor: 'info.main',
                  '&:hover': { bgcolor: 'info.dark' },
                  fontWeight: 800,
                  fontSize: 16,
                  py: 2,
                }}
              >
                {starting === '3KM' ? 'Iniciando...' : results3k?.started ? `3KM ✓ ${new Date(results3k.startTime!).toLocaleTimeString('pt-BR')}` : 'INICIAR 3 KM'}
              </Button>
            </Stack>
            <Typography variant="caption" textAlign="center" display="block" sx={{ mt: 1, opacity: 0.9 }}>
              Clique quando der a largada de cada prova — o tempo começa a contar daí
            </Typography>
          </CardContent>
        </Card>

        {/* Input de chegada */}
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h6" fontWeight={700} gutterBottom>
              Registrar Chegada
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Digite o número de peito — o sistema identifica automaticamente se é 3KM ou 7KM
            </Typography>
            <Stack direction="row" gap={1}>
              <TextField
                id="bib-input"
                fullWidth
                size="medium"
                label="Nº de Peito"
                value={bibNumber}
                onChange={(e) => setBibNumber(e.target.value.replace(/\D/g, ''))}
                onKeyDown={handleKeyPress}
                placeholder="Ex: 150"
                autoFocus
                sx={{ '& input': { fontSize: 28, fontWeight: 700, textAlign: 'center' } }}
              />
              <Button
                variant="contained"
                color="success"
                size="large"
                onClick={recordArrival}
                disabled={loading || !bibNumber}
                sx={{ minWidth: 100, fontWeight: 700, fontSize: 18 }}
              >
                {loading ? '...' : 'OK'}
              </Button>
            </Stack>
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
          </CardContent>
        </Card>

        {/* Última chegada */}
        {lastArrival && (
          <Card sx={{ mb: 3, border: 3, borderColor: 'success.main' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography variant="h5" fontWeight={800} color="success.main">
                    {lastArrival.fullName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Nº {lastArrival.bibNumber} • {lastArrival.modality} • {lastArrival.gender === 'M' ? 'Masc' : lastArrival.gender === 'F' ? 'Fem' : '—'}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="h3" fontWeight={900} fontFamily="monospace">
                    {lastArrival.timeElapsed}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Tempo
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" gap={1} sx={{ mt: 2 }}>
                <Chip label={`Posição: ${lastArrival.position}º`} color="primary" />
                {lastArrival.positionInGender && (
                  <Chip label={`${lastArrival.gender === 'M' ? 'Masc' : 'Fem'}: ${lastArrival.positionInGender}º`} color="secondary" variant="outlined" />
                )}
                {lastArrival.isPrize7k && (
                  <Chip icon={<EmojiEventsIcon />} label="PREMIADO 🏆" color="warning" />
                )}
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* Pódio 7KM */}
        {results7k && results7k.arrivals.length > 0 && (
          <>
            <Typography variant="h6" fontWeight={800} sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
              <EmojiEventsIcon color="warning" />
              PÓDIO 7 KM
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3 }}>
              <Box sx={{ flex: 1 }}>
                <PodiumCard title="GERAL" arrivals={getTopOverall(results7k.arrivals, 5)} />
              </Box>
              <Box sx={{ flex: 1 }}>
                <PodiumCard title="MASCULINO" arrivals={getTopByGender(results7k.arrivals, 'M', 5)} gender="M" />
              </Box>
              <Box sx={{ flex: 1 }}>
                <PodiumCard title="FEMININO" arrivals={getTopByGender(results7k.arrivals, 'F', 5)} gender="F" />
              </Box>
            </Stack>
          </>
        )}

        {/* Resultados completos */}
        <ResultsTable
          title="CLASSIFICAÇÃO 7 KM"
          result={results7k}
          showAll={showAll7k}
          setShowAll={setShowAll7k}
        />
        <ResultsTable
          title="CLASSIFICAÇÃO 3 KM"
          result={results3k}
          showAll={showAll3k}
          setShowAll={setShowAll3k}
        />

        <Divider sx={{ my: 3 }} />
        <Typography variant="caption" color="text.secondary" textAlign="center" display="block">
          Premiação 7KM: 1º ao 5º masculino e 1º ao 5º feminino • 3KM: apenas medalha
        </Typography>
      </Container>
    </Box>
  )
}

export default RunTimingPage
