import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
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
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun'
import DirectionsWalkIcon from '@mui/icons-material/DirectionsWalk'
import { getApiErrorMessage } from '../utils/apiError'
import ThemeToggle from '../components/ThemeToggle'
import axios from 'axios'

const publicApi = axios.create({ baseURL: import.meta.env.VITE_API_URL })

interface Runner {
  bibNumber: number
  fullName: string
  modality: string
  gender: string | null
  arrivalTime: number
  timeElapsed: string
}

interface RaceData {
  started: boolean
  startTime: number | null
  runners: Runner[]
}

const STORAGE_KEY = 'race_timing_all'

function RunTimingPage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [bibNumber, setBibNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastArrival, setLastArrival] = useState<Runner | null>(null)
  const [races, setRaces] = useState<Record<string, RaceData>>({
    '7KM': { started: false, startTime: null, runners: [] },
    '3KM': { started: false, startTime: null, runners: [] },
  })

  // Carregar dados salvos
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      try {
        const data = JSON.parse(saved)
        setRaces(data)
      } catch { /* ignora */ }
    }
  }, [])

  // Salvar quando mudar
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(races))
  }, [races])

  // Manter foco no input
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.activeElement !== inputRef.current && !loading) {
        inputRef.current?.focus()
      }
    }, 500)
    return () => clearInterval(interval)
  }, [loading])

  const formatTime = (ms: number) => {
    const totalSec = Math.floor(ms / 1000)
    const h = Math.floor(totalSec / 3600)
    const m = Math.floor((totalSec % 3600) / 60)
    const s = totalSec % 60
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  const startRace = (modality: '7KM' | '3KM') => {
    const now = Date.now()
    setRaces(prev => ({
      ...prev,
      [modality]: { ...prev[modality], started: true, startTime: now }
    }))
    // Foca no input após iniciar
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  const recordArrival = async () => {
    const num = parseInt(bibNumber)
    if (!num || num <= 0) {
      setError('Digite um número válido')
      setBibNumber('')
      inputRef.current?.focus()
      return
    }
    
    // Verificar se alguma prova está iniciada
    const hasStarted = races['7KM'].started || races['3KM'].started
    if (!hasStarted) {
      setError('Inicie uma prova primeiro!')
      setBibNumber('')
      inputRef.current?.focus()
      return
    }
    
    setLoading(true)
    setError('')
    
    try {
      // Buscar dados do corredor
      const { data: runnerData } = await publicApi.get(`/api/public/rum/by-bib/${num}`)
      const mod = runnerData.modality as '7KM' | '3KM'
      
      // Verificar se a prova está iniciada
      if (!races[mod]?.started) {
        setError(`Nº ${num} é ${mod} — prova não iniciada`)
        setLoading(false)
        setBibNumber('')
        inputRef.current?.focus()
        return
      }
      
      // Verificar se já chegou
      if (races[mod].runners.some(r => r.bibNumber === num)) {
        setError(`Nº ${num} já chegou`)
        setLoading(false)
        setBibNumber('')
        inputRef.current?.focus()
        return
      }
      
      const now = Date.now()
      const timeElapsed = races[mod].startTime ? formatTime(now - races[mod].startTime!) : '00:00:00'
      
      const runner: Runner = {
        bibNumber: num,
        fullName: runnerData.fullName,
        modality: mod,
        gender: runnerData.gender || null,
        arrivalTime: now,
        timeElapsed,
      }
      
      setLastArrival(runner)
      setRaces(prev => ({
        ...prev,
        [mod]: {
          ...prev[mod],
          runners: [...prev[mod].runners, runner].sort((a, b) => a.arrivalTime - b.arrivalTime)
        }
      }))
      setBibNumber('')
      // Vibra no celular se disponível
      if (navigator.vibrate) navigator.vibrate(100)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Número não encontrado'))
      setBibNumber('')
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      recordArrival()
    }
  }

  const getPosition = (modality: string, bibNumber: number) => {
    return races[modality]?.runners.findIndex(r => r.bibNumber === bibNumber) + 1 || 0
  }

  const getPositionByGender = (modality: string, bibNumber: number, gender: string) => {
    const runners = races[modality]?.runners.filter(r => r.gender === gender) || []
    return runners.findIndex(r => r.bibNumber === bibNumber) + 1
  }

  const RaceColumn = ({ modality, title, icon, color }: {
    modality: '7KM' | '3KM'
    title: string
    icon: React.ReactNode
    color: string
  }) => {
    const race = races[modality]
    const top5 = race.runners.slice(0, 5)
    const topMale = race.runners.filter(r => r.gender === 'M').slice(0, 5)
    const topFemale = race.runners.filter(r => r.gender === 'F').slice(0, 5)

    return (
      <Card sx={{ flex: 1, minWidth: 300 }}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
            <Typography variant="h6" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {icon} {title}
            </Typography>
            {!race.started ? (
              <Button
                variant="contained"
                size="small"
                startIcon={<PlayArrowIcon />}
                onClick={() => startRace(modality)}
                sx={{ bgcolor: color, '&:hover': { bgcolor: `${color}dd` }, fontWeight: 700 }}
              >
                INICIAR
              </Button>
            ) : (
              <Chip 
                label={`✓ ${race.startTime ? new Date(race.startTime).toLocaleTimeString('pt-BR') : ''}`} 
                color="success" 
                size="small" 
              />
            )}
          </Stack>

          {race.started ? (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {race.runners.length} chegadas
              </Typography>
              
              {/* Top 5 geral */}
              {top5.length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>GERAL</Typography>
                  <Stack spacing={0.5}>
                    {top5.map((r, i) => (
                      <Box key={r.bibNumber} sx={{ display: 'flex', justifyContent: 'space-between', p: 1, bgcolor: i < 3 ? 'warning.light' : 'transparent', borderRadius: 1 }}>
                        <Typography fontWeight={700}>{i + 1}º — Nº {r.bibNumber}</Typography>
                        <Typography fontFamily="monospace" fontWeight={700}>{r.timeElapsed}</Typography>
                      </Box>
                    ))}
                  </Stack>
                </Box>
              )}

              {/* Top 5 por gênero */}
              {modality === '7KM' && (
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>MASC</Typography>
                    <Stack spacing={0.5}>
                      {topMale.map((r, i) => (
                        <Box key={r.bibNumber} sx={{ display: 'flex', justifyContent: 'space-between', p: 0.5, fontSize: 13 }}>
                          <Typography>{i + 1}º — {r.fullName}</Typography>
                          <Typography fontFamily="monospace">{r.timeElapsed}</Typography>
                        </Box>
                      ))}
                    </Stack>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>FEM</Typography>
                    <Stack spacing={0.5}>
                      {topFemale.map((r, i) => (
                        <Box key={r.bibNumber} sx={{ display: 'flex', justifyContent: 'space-between', p: 0.5, fontSize: 13 }}>
                          <Typography>{i + 1}º — {r.fullName}</Typography>
                          <Typography fontFamily="monospace">{r.timeElapsed}</Typography>
                        </Box>
                      ))}
                    </Stack>
                  </Box>
                </Stack>
              )}
            </>
          ) : (
            <Typography color="text.secondary" textAlign="center" sx={{ py: 3 }}>
              Prova não iniciada
            </Typography>
          )}
        </CardContent>
      </Card>
    )
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5 }}>
      <Box sx={{ bgcolor: 'primary.main', color: 'white' }}>
        <Toolbar>
          <IconButton color="inherit" onClick={() => navigate('/modulos')} aria-label="Voltar">
            <ArrowBackIcon />
          </IconButton>
          <TimerIcon sx={{ mr: 1 }} />
          <Typography variant="h6" sx={{ flexGrow: 1 }}>Cronômetro</Typography>
          <ThemeToggle />
        </Toolbar>
      </Box>

      <Container maxWidth="xl" sx={{ mt: 3 }}>
        {/* Input principal - sempre visível */}
        <Card sx={{ mb: 3, border: 2, borderColor: 'primary.main' }}>
          <CardContent sx={{ textAlign: 'center', py: 3 }}>
            <Typography variant="h6" fontWeight={700} gutterBottom>
              DIGITE O NÚMERO E ENTER
            </Typography>
            <Stack direction="row" gap={2} justifyContent="center" alignItems="center">
              <TextField
                inputRef={inputRef}
                fullWidth
                size="medium"
                label="Nº Peito"
                value={bibNumber}
                onChange={(e) => setBibNumber(e.target.value.replace(/\D/g, ''))}
                onKeyDown={handleKeyPress}
                placeholder="150"
                autoFocus
                disabled={loading}
                sx={{ 
                  maxWidth: 200,
                  '& input': { 
                    fontSize: 32, 
                    fontWeight: 900, 
                    textAlign: 'center',
                    height: '60px',
                  },
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2,
                  }
                }}
              />
              <Button
                variant="contained"
                color="success"
                size="large"
                onClick={recordArrival}
                disabled={loading || !bibNumber}
                sx={{ 
                  minWidth: 120, 
                  height: 60,
                  fontWeight: 800,
                  fontSize: 20,
                  borderRadius: 2,
                }}
              >
                {loading ? '...' : 'OK'}
              </Button>
            </Stack>
            {error && (
              <Alert severity="error" sx={{ mt: 2, maxWidth: 400, mx: 'auto' }}>
                {error}
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* Última chegada - destaque */}
        {lastArrival && (
          <Card sx={{ mb: 3, border: 4, borderColor: 'success.main', bgcolor: 'success.light' }}>
            <CardContent sx={{ textAlign: 'center', py: 4 }}>
              <Typography variant="h3" fontWeight={900} color="success.dark">
                {lastArrival.fullName}
              </Typography>
              <Typography variant="h5" fontWeight={700} color="success.dark" sx={{ mt: 1 }}>
                Nº {lastArrival.bibNumber} • {lastArrival.modality}
              </Typography>
              <Typography variant="h2" fontWeight={900} fontFamily="monospace" color="primary.main" sx={{ mt: 2 }}>
                {lastArrival.timeElapsed}
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
                {getPosition(lastArrival.modality, lastArrival.bibNumber)}º lugar
                {lastArrival.gender && ` • ${lastArrival.gender === 'M' ? 'Masc' : 'Fem'} ${getPositionByGender(lastArrival.modality, lastArrival.bibNumber, lastArrival.gender)}º`}
              </Typography>
              {lastArrival.modality === '7KM' && lastArrival.gender && getPositionByGender(lastArrival.modality, lastArrival.bibNumber, lastArrival.gender) <= 5 && (
                <Chip icon={<EmojiEventsIcon />} label="PREMIADO 🏆" color="warning" sx={{ mt: 2, fontSize: 16, fontWeight: 700 }} />
              )}
            </CardContent>
          </Card>
        )}

        {/* Duas provas lado a lado */}
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={3}>
          <RaceColumn
            modality="7KM"
            title="7 KM"
            icon={<DirectionsRunIcon />}
            color="#4caf50"
          />
          <RaceColumn
            modality="3KM"
            title="3 KM"
            icon={<DirectionsWalkIcon />}
            color="#2196f3"
          />
        </Stack>
      </Container>
    </Box>
  )
}

export default RunTimingPage
