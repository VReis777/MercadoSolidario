import { useEffect, useState } from 'react'
import {
  Alert,
  AppBar,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import CancelIcon from '@mui/icons-material/Cancel'
import { useNavigate, useParams } from 'react-router-dom'
import familyService, { BenefitVerifyResponse } from '../services/familyService'
import { getApiErrorMessage } from '../utils/apiError'

function formatDateTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

// Página pública de verificação do QR Code de beneficiado —
// a família escaneia o QR recebido por WhatsApp/e-mail e confirma o benefício.
function BenefitVerifyPage() {
  const { code } = useParams<{ code: string }>()
  const navigate = useNavigate()
  const [result, setResult] = useState<BenefitVerifyResponse | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!code) {
      setError('Código não informado.')
      setLoading(false)
      return
    }
    familyService.verifyBenefitCode(code)
      .then(setResult)
      .catch((e) => setError(getApiErrorMessage(e, 'Não foi possível verificar o código.')))
      .finally(() => setLoading(false))
  }, [code])

  return (
    <Box component="main" sx={{ bgcolor: '#FBF9F1', minHeight: '100vh' }}>
      <AppBar position="sticky" elevation={1} sx={{ bgcolor: '#1B2A6B' }}>
        <Toolbar sx={{ gap: 2 }}>
          <Box
            component="img"
            src="/logo-mercado-solidario.png"
            alt="Logo do Mercado Solidário Petrópolis"
            sx={{ height: { xs: 44, md: 56 }, width: 'auto', cursor: 'pointer' }}
            onClick={() => navigate('/')}
          />
          <Typography sx={{ color: '#FFC42E', fontWeight: 800, letterSpacing: 1 }}>
            VERIFICAÇÃO DE BENEFÍCIO
          </Typography>
        </Toolbar>
      </AppBar>

      <Container maxWidth="xs" sx={{ py: 6 }}>
        {loading ? (
          <Box sx={{ textAlign: 'center', py: 8 }}><CircularProgress /></Box>
        ) : (
          <Stack spacing={3}>
            {error && <Alert severity="error">{error}</Alert>}
            {result && (
              <Paper
                elevation={0}
                sx={{
                  p: 4, textAlign: 'center', borderRadius: 3, bgcolor: '#FFFFFF',
                  border: result.valid ? '3px solid #2E9E5B' : '3px solid #C9CDD6',
                }}
              >
                {result.valid ? (
                  <CheckCircleIcon sx={{ fontSize: 64, color: '#2E9E5B' }} />
                ) : (
                  <CancelIcon sx={{ fontSize: 64, color: '#9AA3B5' }} />
                )}
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1B2A6B', mt: 1 }}>
                  {result.valid ? 'BENEFÍCIO CONFIRMADO' : 'NÃO CONFIRMADO'}
                </Typography>
                {result.valid && result.firstName && (
                  <Typography variant="h6" sx={{ color: '#1B2A6B', mt: 2 }}>
                    Família de {result.firstName}
                  </Typography>
                )}
                {result.valid && result.maskedCpf && (
                  <Typography sx={{ color: '#44506B' }}>
                    CPF: <strong>{result.maskedCpf}</strong>
                  </Typography>
                )}
                {result.valid && result.slotTime && (
                  <Typography sx={{ color: '#1B2A6B', fontWeight: 700, mt: 1 }}>
                    🕒 Horário designado: <strong>{result.slotTime}</strong>
                  </Typography>
                )}
                {result.valid && (result.checkedInAt || result.deliveredAt) && (
                  <Box sx={{ mt: 2, textAlign: 'left', bgcolor: '#F4F1E8', borderRadius: 2, p: 1.5 }}>
                    {result.checkedInAt && (
                      <Typography variant="body2" sx={{ color: '#44506B' }}>
                        📥 Entrada na fila: <strong>{formatDateTime(result.checkedInAt)}</strong>
                      </Typography>
                    )}
                    {result.deliveredAt && (
                      <Typography variant="body2" sx={{ color: '#44506B' }}>
                        📤 Saída (benefício entregue): <strong>{formatDateTime(result.deliveredAt)}</strong>
                      </Typography>
                    )}
                  </Box>
                )}
                <Typography sx={{ color: '#44506B', mt: 2 }}>
                  {result.message}
                </Typography>
              </Paper>
            )}
            <Button variant="outlined" onClick={() => navigate('/')}>
              Voltar à página inicial
            </Button>
          </Stack>
        )}
      </Container>
    </Box>
  )
}

export default BenefitVerifyPage
