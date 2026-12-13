import { useEffect, useState, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { getApiErrorMessage } from '../utils/apiError'
import ThemeToggle from '../components/ThemeToggle'
import runnersData from '../data/raceRunners.json'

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
const MODALITIES = ['7KM', '3KM'] as const
type Modality = typeof MODALITIES[number]

function RunTimingPage() {
  const navigate = useNavigate()
  const { modality: modParam } = useParams()
  const focusedModality = (modParam?.toUpperCase() === '7KM' || modParam?.toUpperCase() === '3KM')
    ? modParam!.toUpperCase() as Modality
    : null
  const inputRef = useRef<HTMLInputElement>(null)
  const [bibNumber, setBibNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastArrival, setLastArrival] = useState<Runner | null>(null)
  const [bulkText, setBulkText] = useState('')
  const [showBulk, setShowBulk] = useState(false)
  const [showAll, setShowAll] = useState(false)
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

  const startRace = (modality: Modality) => {
    const now = Date.now()
    setRaces(prev => ({
      ...prev,
      [modality]: { ...prev[modality], started: true, startTime: now }
    }))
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

    // Na página de uma prova específica, exige que ela esteja iniciada
    if (focusedModality && !races[focusedModality].started) {
      setError(`Inicie a prova ${focusedModality} primeiro!`)
      setBibNumber('')
      inputRef.current?.focus()
      return
    }
    if (!focusedModality && !races['7KM'].started && !races['3KM'].started) {
      setError('Inicie uma prova primeiro!')
      setBibNumber('')
      inputRef.current?.focus()
      return
    }

    setLoading(true)
    setError('')

    try {
      // Busca local — funciona offline, sem depender do backend
      const found = runnersData.runners.find(r => r.bib === num || r.position === num)
      if (!found) {
        setError(`Número ${num} não encontrado`)
        setLoading(false)
        setBibNumber('')
        inputRef.current?.focus()
        return
      }
      const mod = found.modality as Modality
      const displayBib = found.bib

      // Na página dedicada, rejeita número da outra prova
      if (focusedModality && mod !== focusedModality) {
        setError(`Nº ${num} é ${mod} — use a página ${mod === '7KM' ? '/cronometro/7km' : '/cronometro/3km'}`)
        setLoading(false)
        setBibNumber('')
        inputRef.current?.focus()
        return
      }

      // Verificar se a prova está iniciada
      if (!races[mod]?.started) {
        setError(`Nº ${num} é ${mod} — prova não iniciada`)
        setLoading(false)
        setBibNumber('')
        inputRef.current?.focus()
        return
      }

      // Verificar se já chegou
      if (races[mod].runners.some(r => r.bibNumber === displayBib)) {
        setError(`Nº ${num} já chegou`)
        setLoading(false)
        setBibNumber('')
        inputRef.current?.focus()
        return
      }

      const now = Date.now()
      const timeElapsed = races[mod].startTime ? formatTime(now - races[mod].startTime!) : '00:00:00'

      const runner: Runner = {
        bibNumber: displayBib,
        fullName: found.name,
        modality: mod,
        gender: found.gender || null,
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

  // Importa lista de números de uma vez (colar números separados por espaço/vírgula)
  const importBulk = () => {
    const nums = bulkText.split(/[^0-9]+/).map(Number).filter(n => n > 0)
    if (nums.length === 0) {
      setError('Nenhum número válido')
      return
    }
    setError('')
    let added = 0
    let skipped = 0
    setRaces(prev => {
      const next: Record<string, RaceData> = {
        '7KM': { ...prev['7KM'], runners: [...prev['7KM'].runners] },
        '3KM': { ...prev['3KM'], runners: [...prev['3KM'].runners] },
      }
      let baseTime = Date.now()
      for (const num of nums) {
        const found = runnersData.runners.find(r => r.bib === num || r.position === num)
        if (!found) { skipped++; continue }
        const mod = found.modality as Modality
        const displayBib = found.bib
        const race = next[mod]
        // auto-inicia a prova se necessário
        if (!race.started) {
          race.started = true
          race.startTime = baseTime
        }
        if (race.runners.some(r => r.bibNumber === displayBib)) { skipped++; continue }
        const arrivalTime = baseTime + added * 1000
        race.runners.push({
          bibNumber: displayBib,
          fullName: found.name,
          modality: mod,
          gender: found.gender || null,
          arrivalTime,
          timeElapsed: race.startTime ? formatTime(arrivalTime - race.startTime) : '00:00:00',
        })
        added++
      }
      next['7KM'].runners.sort((a, b) => a.arrivalTime - b.arrivalTime)
      next['3KM'].runners.sort((a, b) => a.arrivalTime - b.arrivalTime)
      return next
    })
    setLastArrival(null)
    setBulkText('')
    setShowBulk(false)
    if (added > 0) {
      setError(``)
    }
    if (skipped > 0) {
      setError(`${skipped} número(s) ignorado(s) (inválido ou já registrado)`)
    }
    inputRef.current?.focus()
  }

  const getPosition = (modality: string, bibNumber: number) => {
    return races[modality]?.runners.findIndex(r => r.bibNumber === bibNumber) + 1 || 0
  }

  const getPositionByGender = (modality: string, bibNumber: number, gender: string) => {
    const runners = races[modality]?.runners.filter(r => r.gender === gender) || []
    return runners.findIndex(r => r.bibNumber === bibNumber) + 1
  }

  const InputCard = () => (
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
          <Alert severity="error" sx={{ mt: 2, maxWidth: 500, mx: 'auto' }}>
            {error}
          </Alert>
        )}
        <Button
          size="small"
          variant="text"
          onClick={() => setShowBulk(v => !v)}
          sx={{ mt: 1 }}
        >
          {showBulk ? 'Ocultar importação' : 'Importar lista de números'}
        </Button>
        {showBulk && (
          <Box sx={{ mt: 1, maxWidth: 500, mx: 'auto' }}>
            <TextField
              fullWidth
              multiline
              minRows={2}
              size="small"
              placeholder="Cole os números separados por espaço ou vírgula: 52 42 132 108 ..."
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            <Button
              variant="contained"
              color="primary"
              sx={{ mt: 1 }}
              onClick={importBulk}
              disabled={!bulkText.trim()}
            >
              REGISTRAR TODOS
            </Button>
          </Box>
        )}
      </CardContent>
    </Card>
  )

  const LastArrivalCard = ({ modality }: { modality?: Modality }) => {
    const arrival = modality ? (lastArrival?.modality === modality ? lastArrival : null) : lastArrival
    if (!arrival) return null
    return (
      <Card sx={{ mb: 3, border: 4, borderColor: 'success.main', bgcolor: 'success.light' }}>
        <CardContent sx={{ textAlign: 'center', py: 4 }}>
          <Typography variant="h3" fontWeight={900} color="success.dark">
            {arrival.fullName}
          </Typography>
          <Typography variant="h5" fontWeight={700} color="success.dark" sx={{ mt: 1 }}>
            Nº {arrival.bibNumber} • {arrival.modality}
          </Typography>
          <Typography variant="h2" fontWeight={900} fontFamily="monospace" color="primary.main" sx={{ mt: 2 }}>
            {arrival.timeElapsed}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
            {getPosition(arrival.modality, arrival.bibNumber)}º lugar
            {arrival.gender && ` • ${arrival.gender === 'M' ? 'Masc' : 'Fem'} ${getPositionByGender(arrival.modality, arrival.bibNumber, arrival.gender)}º`}
          </Typography>
          {arrival.modality === '7KM' && arrival.gender && getPositionByGender(arrival.modality, arrival.bibNumber, arrival.gender) <= 5 && (
            <Chip icon={<EmojiEventsIcon />} label="PREMIADO 🏆" color="warning" sx={{ mt: 2, fontSize: 16, fontWeight: 700 }} />
          )}
        </CardContent>
      </Card>
    )
  }

  const RaceColumn = ({ modality, title, icon, color }: {
    modality: Modality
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
                    {(showAll ? race.runners : top5).map((r, i) => (
                      <Box key={r.bibNumber} sx={{ display: 'flex', justifyContent: 'space-between', p: 1, bgcolor: i < 3 ? 'warning.light' : 'transparent', borderRadius: 1 }}>
                        <Typography fontWeight={700}>{i + 1}º — Nº {r.bibNumber} {r.fullName}</Typography>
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
              {race.runners.length > 5 && (
                <Button
                  size="small"
                  variant="text"
                  onClick={() => setShowAll(v => !v)}
                  sx={{ mt: 1 }}
                >
                  {showAll ? 'Ver menos' : `Ver todos (${race.runners.length})`}
                </Button>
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

  // ===== PÁGINA DEDICADA DE UMA PROVA (/cronometro/7km ou /3km) =====
  if (focusedModality) {
    const is7 = focusedModality === '7KM'
    return (
      <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5 }}>
        <Box sx={{ bgcolor: is7 ? '#2e7d32' : '#1565c0', color: 'white' }}>
          <Toolbar>
            <IconButton color="inherit" onClick={() => navigate('/cronometro')} aria-label="Voltar">
              <ArrowBackIcon />
            </IconButton>
            <TimerIcon sx={{ mr: 1 }} />
            <Typography variant="h6" sx={{ flexGrow: 1 }}>
              Cronômetro — {focusedModality}
            </Typography>
            <ThemeToggle />
          </Toolbar>
        </Box>

        <Container maxWidth="md" sx={{ mt: 3 }}>
          <InputCard />
          <LastArrivalCard modality={focusedModality} />
          <RaceColumn
            modality={focusedModality}
            title={is7 ? '7 KM' : '3 KM'}
            icon={is7 ? <DirectionsRunIcon /> : <DirectionsWalkIcon />}
            color={is7 ? '#4caf50' : '#2196f3'}
          />
        </Container>
      </Box>
    )
  }

  // ===== PÁGINA PRINCIPAL (/cronometro) — hub com botões =====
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
        {/* Botões de acesso rápido para cada prova */}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
          <Button
            variant="contained"
            size="large"
            fullWidth
            onClick={() => navigate('/cronometro/7km')}
            startIcon={<DirectionsRunIcon />}
            endIcon={<ChevronRightIcon />}
            sx={{
              py: 3,
              bgcolor: '#2e7d32',
              '&:hover': { bgcolor: '#1b5e20' },
              fontWeight: 800,
              fontSize: 20,
            }}
          >
            7 KM {races['7KM'].started && `(${races['7KM'].runners.length})`}
          </Button>
          <Button
            variant="contained"
            size="large"
            fullWidth
            onClick={() => navigate('/cronometro/3km')}
            startIcon={<DirectionsWalkIcon />}
            endIcon={<ChevronRightIcon />}
            sx={{
              py: 3,
              bgcolor: '#1565c0',
              '&:hover': { bgcolor: '#0d47a1' },
              fontWeight: 800,
              fontSize: 20,
            }}
          >
            3 KM {races['3KM'].started && `(${races['3KM'].runners.length})`}
          </Button>
        </Stack>

        {/* Status das provas */}
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} sx={{ mb: 3 }}>
          {MODALITIES.map((mod) => {
            const race = races[mod]
            const is7 = mod === '7KM'
            return (
              <Card
                key={mod}
                sx={{
                  flex: 1,
                  cursor: 'pointer',
                  border: 2,
                  borderColor: race.started ? (is7 ? '#4caf50' : '#2196f3') : 'divider',
                  '&:hover': { boxShadow: 4 },
                }}
                onClick={() => navigate(`/cronometro/${mod.toLowerCase()}`)}
              >
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <Typography variant="h5" fontWeight={800}>
                    {mod}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {race.started
                      ? `Iniciada ${race.startTime ? new Date(race.startTime).toLocaleTimeString('pt-BR') : ''} • ${race.runners.length} chegadas`
                      : 'Não iniciada — toque para abrir'}
                  </Typography>
                </CardContent>
              </Card>
            )
          })}
        </Stack>

        {/* Visão unificada: input que detecta a modalidade + ambas classificações */}
        <InputCard />
        <LastArrivalCard />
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
