import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  IconButton,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import TimerIcon from '@mui/icons-material/Timer'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { getApiErrorMessage } from '../utils/apiError'
import ThemeToggle from '../components/ThemeToggle'
import axios from 'axios'

const publicApi = axios.create({ baseURL: import.meta.env.VITE_API_URL })

interface RunnerData {
  id: number
  fullName: string
  modality: string
  shirtSize: string | null
  status: string
  bibNumber: number | null
  gender?: string | null
}

interface Arrival {
  bibNumber: number
  fullName: string
  modality: string
  gender: string | null
  arrivalTime: number // timestamp
  timeElapsed: string
}

const STORAGE_KEY = (mod: string) => `race_timing_${mod}`
const START_KEY = (mod: string) => `race_start_${mod}`

function RunTimingPage() {
  const { modality } = useParams<{ modality: string }>()
  const navigate = useNavigate()
  const mod = (modality || '7km').toUpperCase() as '7KM' | '3KM'
  const is7k = mod === '7KM'
  
  const [bibNumber, setBibNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastArrival, setLastArrival] = useState<Arrival | null>(null)
  const [arrivals, setArrivals] = useState<Arrival[]>([])
  const [startTime, setStartTime] = useState<number | null>(null)
  const [started, setStarted] = useState(false)

  // Carregar dados do localStorage
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY(mod))
    if (saved) {
      try { setArrivals(JSON.parse(saved)) } catch { /* ignora */ }
    }
    const start = localStorage.getItem(START_KEY(mod))
    if (start) {
      setStartTime(parseInt(start))
      setStarted(true)
    }
  }, [mod])

  // Salvar no localStorage quando mudar
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY(mod), JSON.stringify(arrivals))
  }, [arrivals, mod])

  const startRace = () => {
    const now = Date.now()
    setStartTime(now)
    setStarted(true)
    localStorage.setItem(START_KEY(mod), now.toString())
  }

  const formatTime = (ms: number) => {
    const totalSec = Math.floor(ms / 1000)
    const h = Math.floor(totalSec / 3600)
    const m = Math.floor((totalSec % 3600) / 60)
    const s = totalSec % 60
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  const recordArrival = async () => {
    const num = parseInt(bibNumber)
    if (!num || num <= 0) {
      setError('Digite um número de peito válido')
      return
    }
    if (!started) {
      setError('Clique em INICIAR PROVA primeiro!')
      return
    }
    
    setLoading(true)
    setError('')
    setLastArrival(null)
    
    try {
      // Buscar dados reais do corredor pelo número de peito
      const { data: runner } = await publicApi.get<RunnerData>(`/api/public/rum/by-bib/${num}`)
      
      // Verificar se é da modalidade correta
      if (runner.modality !== mod) {
        setError(`Nº ${num} é ${runner.modality}, não ${mod}`)
        setLoading(false)
        return
      }
      
      const now = Date.now()
      const timeElapsed = startTime ? formatTime(now - startTime) : '00:00:00'
      
      const arrival: Arrival = {
        bibNumber: num,
        fullName: runner.fullName,
        modality: mod,
        gender: (runner as any).gender || null,
        arrivalTime: now,
        timeElapsed,
      }
      
      setLastArrival(arrival)
      setArrivals(prev => [...prev, arrival].sort((a, b) => a.arrivalTime - b.arrivalTime))
      setBibNumber('')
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

  // Calcular posições
  const getPosition = (bibNumber: number) => {
    const sorted = [...arrivals].sort((a, b) => a.arrivalTime - b.arrivalTime)
    return sorted.findIndex(a => a.bibNumber === bibNumber) + 1
  }

  const getPositionByGender = (bibNumber: number, gender: string) => {
    const sorted = arrivals
      .filter(a => a.gender === gender)
      .sort((a, b) => a.arrivalTime - b.arrivalTime)
    return sorted.findIndex(a => a.bibNumber === bibNumber) + 1
  }

  const topOverall = arrivals.slice(0, 10)
  const topMale = arrivals.filter(a => a.gender === 'M').slice(0, 5)
  const topFemale = arrivals.filter(a => a.gender === 'F').slice(0, 5)

  const PodiumCard = ({ title, items }: {
    title: string
    items: Arrival[]
  }) => (
    <Card variant="outlined" sx={{ mb: 2 }}>
      <CardContent>
        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.5 }}>
          {title}
        </Typography>
        {items.length === 0 ? (
          <Typography variant="body2" color="text.secondary">Nenhum ainda</Typography>
        ) : (
          <Stack spacing={0.5}>
            {items.map((a, i) => (
              <Box
                key={a.bibNumber}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  p: 1,
                  borderRadius: 1,
                  bgcolor: i < 3 ? 'warning.light' : 'transparent',
                  border: i < 3 ? '2px solid' : '1px solid',
                  borderColor: i < 3 ? 'warning.main' : 'divider',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography fontWeight={900} sx={{ fontSize: 18, minWidth: 30, color: i < 3 ? 'warning.dark' : 'text.primary' }}>
                    {i + 1}º
                  </Typography>
                  <Box>
                    <Typography fontWeight={700} fontSize={14}>Nº {a.bibNumber}</Typography>
                    <Typography variant="caption" color="text.secondary">{a.fullName}</Typography>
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

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5 }}>
      <Box sx={{ bgcolor: 'primary.main', color: 'white' }}>
        <Toolbar>
          <IconButton color="inherit" onClick={() => navigate('/modulos')} aria-label="Voltar">
            <ArrowBackIcon />
          </IconButton>
          <TimerIcon sx={{ mr: 1 }} />
          <Typography variant="h6" sx={{ flexGrow: 1 }}>
            Cronômetro — {is7k ? '7 KM' : '3 KM'}
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </Box>

      <Container maxWidth="md" sx={{ mt: 3 }}>
        {/* Botão de largada */}
        {!started ? (
          <Card sx={{ mb: 3, bgcolor: 'primary.main', color: 'white' }}>
            <CardContent sx={{ textAlign: 'center', py: 4 }}>
              <Typography variant="h5" fontWeight={800} gutterBottom>
                {is7k ? 'PROVA 7 KM' : 'PROVA 3 KM'}
              </Typography>
              <Typography variant="body1" sx={{ mb: 3, opacity: 0.9 }}>
                Clique quando der a largada oficial
              </Typography>
              <Button
                variant="contained"
                size="large"
                startIcon={<PlayArrowIcon />}
                onClick={startRace}
                sx={{
                  bgcolor: 'success.main',
                  '&:hover': { bgcolor: 'success.dark' },
                  fontWeight: 800,
                  fontSize: 20,
                  px: 6,
                  py: 2,
                }}
              >
                INICIAR PROVA
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Alert severity="success" sx={{ mb: 3, fontWeight: 700 }}>
            <TimerIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
            Prova em andamento — largada às {new Date(startTime!).toLocaleTimeString('pt-BR')}
          </Alert>
        )}

        {/* Input de chegada */}
        {started && (
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" fontWeight={700} gutterBottom>
                Registrar Chegada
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
        )}

        {/* Última chegada */}
        {lastArrival && (
          <Card sx={{ mb: 3, border: 3, borderColor: 'success.main' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography variant="h5" fontWeight={800} color="success.main">
                    Nº {lastArrival.bibNumber}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {lastArrival.fullName}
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
                <Chip label={`Posição: ${getPosition(lastArrival.bibNumber)}º`} color="primary" />
                {lastArrival.gender && (
                  <Chip 
                    label={`${lastArrival.gender === 'M' ? 'Masc' : 'Fem'}: ${getPositionByGender(lastArrival.bibNumber, lastArrival.gender)}º`} 
                    color="secondary" 
                    variant="outlined" 
                  />
                )}
                {is7k && lastArrival.gender && getPositionByGender(lastArrival.bibNumber, lastArrival.gender) <= 5 && (
                  <Chip icon={<EmojiEventsIcon />} label="PREMIADO 🏆" color="warning" />
                )}
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* Pódio 7KM */}
        {is7k && arrivals.length > 0 && (
          <>
            <Typography variant="h6" fontWeight={800} sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
              <EmojiEventsIcon color="warning" />
              PÓDIO 7 KM
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3 }}>
              <Box sx={{ flex: 1 }}>
                <PodiumCard title="GERAL" items={topOverall} />
              </Box>
              <Box sx={{ flex: 1 }}>
                <PodiumCard title="MASCULINO" items={topMale} />
              </Box>
              <Box sx={{ flex: 1 }}>
                <PodiumCard title="FEMININO" items={topFemale} />
              </Box>
            </Stack>
          </>
        )}

        {/* Classificação completa */}
        {arrivals.length > 0 && (
          <Card>
            <CardContent>
              <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>
                CLASSIFICAÇÃO {mod} ({arrivals.length} chegadas)
              </Typography>
              <Stack spacing={0.5} sx={{ maxHeight: 400, overflow: 'auto' }}>
                {arrivals.map((a, i) => (
                  <Box
                    key={`${a.bibNumber}-${a.arrivalTime}`}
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
                        {i + 1}º
                      </Typography>
                      <Typography fontWeight={600} fontSize={14} sx={{ flex: 1 }}>
                        Nº {a.bibNumber} — {a.fullName}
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
            </CardContent>
          </Card>
        )}

        {started && arrivals.length === 0 && (
          <Alert severity="info" sx={{ mt: 3 }}>
            Nenhuma chegada registrada ainda. Digite o número de peito acima.
          </Alert>
        )}
      </Container>
    </Box>
  )
}

export default RunTimingPage
