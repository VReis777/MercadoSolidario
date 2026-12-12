import { useEffect, useState } from 'react'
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
  Tab,
  Tabs,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import TimerIcon from '@mui/icons-material/Timer'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import { useNavigate } from 'react-router-dom'
import runService, { RunArrivalResponse, RunRaceResult } from '../services/runService'
import { getApiErrorMessage } from '../utils/apiError'
import ThemeToggle from '../components/ThemeToggle'

function RunTimingPage() {
  const navigate = useNavigate()
  const [modality, setModality] = useState<'3KM' | '7KM'>('7KM')
  const [bibNumber, setBibNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastArrival, setLastArrival] = useState<RunArrivalResponse | null>(null)
  const [results, setResults] = useState<RunRaceResult | null>(null)
  const [showResults, setShowResults] = useState(false)

  const loadResults = async (mod: string) => {
    try {
      const res = await runService.getRaceResults(mod)
      setResults(res)
    } catch {
      // silencioso
    }
  }

  useEffect(() => {
    loadResults(modality)
    const interval = setInterval(() => loadResults(modality), 30000) // atualiza a cada 30s
    return () => clearInterval(interval)
  }, [modality])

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
      loadResults(modality)
      // Foca no campo pra digitar o próximo
      setTimeout(() => document.getElementById('bib-input')?.focus(), 100)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Erro ao registrar chegada'))
    } finally {
      setLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      recordArrival()
    }
  }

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

      <Container maxWidth="sm" sx={{ mt: 3 }}>
        {/* Seletor de modalidade */}
        <Tabs
          value={modality}
          onChange={(_, v) => setModality(v)}
          sx={{ mb: 3 }}
          variant="fullWidth"
        >
          <Tab value="7KM" label="7 KM — Corrida" />
          <Tab value="3KM" label="3 KM — Caminhada" />
        </Tabs>

        {/* Input rápido */}
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h6" fontWeight={700} gutterBottom>
              Registrar Chegada
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Digite o número de peito e pressione Enter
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
                sx={{ '& input': { fontSize: 24, fontWeight: 700, textAlign: 'center' } }}
              />
              <Button
                variant="contained"
                color="success"
                size="large"
                onClick={recordArrival}
                disabled={loading || !bibNumber}
                sx={{ minWidth: 120, fontWeight: 700 }}
              >
                {loading ? '...' : 'OK'}
              </Button>
            </Stack>
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
          </CardContent>
        </Card>

        {/* Última chegada registrada */}
        {lastArrival && (
          <Card sx={{ mb: 3, border: 2, borderColor: 'success.main' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography variant="h5" fontWeight={800} color="success.main">
                    {lastArrival.fullName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Nº {lastArrival.bibNumber} • {lastArrival.modality}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="h4" fontWeight={900}>
                    {lastArrival.timeElapsed}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Tempo de prova
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" gap={1} sx={{ mt: 2 }}>
                <Chip
                  label={`Geral: ${lastArrival.position}º`}
                  color="primary"
                  variant="outlined"
                />
                {lastArrival.positionInGender && (
                  <Chip
                    label={`${lastArrival.gender === 'M' ? 'Masc' : 'Fem'}: ${lastArrival.positionInGender}º`}
                    color="secondary"
                    variant="outlined"
                  />
                )}
                {lastArrival.isPrize7k && (
                  <Chip
                    icon={<EmojiEventsIcon />}
                    label="PREMIADO 🏆"
                    color="warning"
                  />
                )}
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* Resultados parciais */}
        <Card>
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h6" fontWeight={700}>
                Classificação {modality}
              </Typography>
              <Button
                size="small"
                variant="outlined"
                onClick={() => setShowResults(!showResults)}
              >
                {showResults ? 'Ocultar' : 'Ver todos'}
              </Button>
            </Stack>

            {results && results.arrivals.length > 0 ? (
              <Stack spacing={1}>
                {results.arrivals.slice(0, showResults ? 100 : 10).map((a, i) => (
                  <Box
                    key={a.id}
                    sx={{
                      p: 1.5,
                      borderRadius: 1,
                      bgcolor: i < 3 ? 'warning.light' : 'background.paper',
                      border: i < 3 ? '1px solid' : '1px solid',
                      borderColor: i < 3 ? 'warning.main' : 'divider',
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Box>
                        <Typography fontWeight={700}>
                          {i + 1}º — {a.fullName}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Nº {a.bibNumber} • {a.gender === 'M' ? 'Masc' : a.gender === 'F' ? 'Fem' : '—'}
                        </Typography>
                      </Box>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography fontWeight={700} fontFamily="monospace">
                          {a.timeElapsed}
                        </Typography>
                        {a.isPrize7k && <EmojiEventsIcon color="warning" fontSize="small" />}
                      </Box>
                    </Stack>
                  </Box>
                ))}
                {results.arrivals.length > 10 && !showResults && (
                  <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ py: 1 }}>
                    + {results.arrivals.length - 10} chegadas • Toque em "Ver todos" para lista completa
                  </Typography>
                )}
              </Stack>
            ) : (
              <Typography color="text.secondary" textAlign="center" sx={{ py: 3 }}>
                Nenhuma chegada registrada ainda
              </Typography>
            )}
          </CardContent>
        </Card>

        {/* Info da largada */}
        {results?.startTime && (
          <Alert severity="info" sx={{ mt: 3 }}>
            <Typography variant="body2">
              <strong>Largada:</strong> {new Date(results.startTime).toLocaleString('pt-BR')}
            </Typography>
          </Alert>
        )}
      </Container>
    </Box>
  )
}

export default RunTimingPage
