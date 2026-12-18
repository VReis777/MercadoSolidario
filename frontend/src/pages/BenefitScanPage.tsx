import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,

  Stack,
  TextField,

  Typography,
} from '@mui/material'
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import { Html5Qrcode } from 'html5-qrcode'
import familyService from '../services/familyService'
import { Family } from '../types/family'
import { getApiErrorMessage } from '../utils/apiError'

function formatDateTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

const STATUS_LABELS: Record<string, string> = {
  CADASTRADA: 'Cadastrada',
  EM_ANALISE: 'Em análise',
  APROVADA: 'Aprovada',
  CONTEMPLADA: 'Contemplada',
  EM_ATENDIMENTO: 'Em atendimento',
  ATENDIDA: 'Beneficiada',
  INATIVA: 'Inativa',
  CANCELADA: 'Cancelada',
}

// Scanner do QR de beneficiado: a equipe escaneia o QR que a família
// recebeu e registra os dois estágios — check-in (em atendimento)
// e conclusão (beneficiada).
function BenefitScanPage() {

  const [code, setCode] = useState('')
  const [family, setFamily] = useState<Family | null>(null)
  const [loading, setLoading] = useState(false)
  const [acting, setActing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [scanning, setScanning] = useState(false)
  const [cameraError, setCameraError] = useState(false)
  const insecureContext = typeof window !== 'undefined' && !window.isSecureContext
  const scannerRef = useRef<Html5Qrcode | null>(null)

  const stopScanner = () => {
    scannerRef.current?.stop().catch(() => undefined)
    scannerRef.current = null
    setScanning(false)
  }

  const startScanner = async () => {
    setError('')
    setFamily(null)
    setMessage('')
    setCameraError(false)
    setScanning(true)
    try {
      await new Promise((resolve) => setTimeout(resolve, 100))
      const element = document.getElementById('qr-reader-benefit')
      if (!element) throw new Error('leitor não renderizado')
      const scanner = new Html5Qrcode('qr-reader-benefit')
      scannerRef.current = scanner
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decoded) => {
          stopScanner()
          setCode(decoded)
          void check(decoded)
        },
        () => undefined
      )
    } catch {
      setScanning(false)
      setCameraError(true)
    }
  }

  useEffect(() => () => {
    scannerRef.current?.stop().catch(() => undefined)
  }, [])

  const cleanCode = (raw: string): string => {
    const match = raw.match(/verificar\/([A-Za-z0-9-]+)/)
    return match ? match[1] : raw.trim()
  }

  const check = async (raw?: string) => {
    const value = cleanCode(raw ?? code)
    if (!value) return
    setLoading(true)
    setError('')
    setMessage('')
    try {
      setFamily(await familyService.lookupByBenefitCode(value))
    } catch (loadError) {
      setFamily(null)
      setError(getApiErrorMessage(loadError, 'QR Code de benefício não encontrado.'))
    } finally {
      setLoading(false)
    }
  }

  const act = async (kind: 'checkin' | 'complete') => {
    if (!family) return
    setActing(true)
    setError('')
    setMessage('')
    try {
      const updated = kind === 'checkin'
        ? await familyService.benefitCheckin(family.id)
        : await familyService.benefitComplete(family.id)
      setFamily(updated)
      setMessage(kind === 'checkin'
        ? 'Check-in registrado — família em atendimento.'
        : 'Atendimento concluído — família marcada como beneficiada! 🎉')
    } catch (actionError) {
      setError(getApiErrorMessage(actionError, 'Não foi possível registrar.'))
    } finally {
      setActing(false)
    }
  }

  const nextFamily = () => {
    setFamily(null)
    setCode('')
    setMessage('')
    setError('')
    void startScanner()
  }

  const status = family?.status || ''
  const canCheckin = status === 'CONTEMPLADA' || status === 'APROVADA'

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <QrCodeScannerIcon />
        <Typography variant="h5" sx={{ flexGrow: 1 }}>Verificar Família Contemplada</Typography>
      </Box>
      <Container maxWidth="sm" sx={{ mt: 3 }}>
        <Card sx={{ mb: 2 }}>
          <CardContent>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Aponte a câmera para o QR Code que a família recebeu, ou cole/digite o código/link abaixo.
            </Typography>
            {(cameraError || insecureContext) && (
              <Card
                variant="outlined"
                sx={{
                  mb: 2, borderColor: 'warning.main',
                  cursor: insecureContext ? 'default' : 'pointer',
                  ...(insecureContext ? {} : { '&:hover': { bgcolor: 'action.hover' } }),
                }}
                onClick={insecureContext ? undefined : () => void startScanner()}
              >
                <CardContent>
                  <Typography fontWeight={700} color="warning.dark" gutterBottom>
                    {insecureContext ? 'Câmera não disponível neste acesso' : 'Câmera bloqueada ou sem permissão'}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {insecureContext ? (
                      <>
                        O navegador só libera câmera em <strong>HTTPS</strong>. Neste endereço local
                        (http://...) o leitor não abre — use o campo de código abaixo ou acesse pelo
                        site oficial (https://), onde o leitor funciona.
                      </>
                    ) : (
                      <>
                        Para liberar, toque no cadeado ao lado do endereço do site →
                        <strong> Permissões</strong> → ative <strong>Câmera</strong>.
                      </>
                    )}
                  </Typography>
                  {!insecureContext && (
                    <Typography variant="body2" color="primary" fontWeight={700} sx={{ mt: 1 }}>
                      Toque aqui para tentar novamente
                    </Typography>
                  )}
                </CardContent>
              </Card>
            )}
            {!scanning && insecureContext ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Use o campo abaixo para verificar pelo código ou link do QR.
              </Typography>
            ) : !scanning ? (
              <Button
                variant="contained" color="secondary" fullWidth
                startIcon={<QrCodeScannerIcon />}
                onClick={() => void startScanner()}
                sx={{ mb: 2 }}
              >
                Abrir leitor de QR (câmera)
              </Button>
            ) : (
              <>
                <Box id="qr-reader-benefit" sx={{ mb: 1, borderRadius: 1, overflow: 'hidden' }} />
                <Button variant="outlined" fullWidth onClick={stopScanner} sx={{ mb: 2 }}>
                  Fechar câmera
                </Button>
              </>
            )}
            <Stack direction="row" gap={1}>
              <TextField
                fullWidth
                size="small"
                label="Código ou link do QR"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void check()}
                placeholder="Cole o link ou código recebido"
              />
              <Button variant="contained" onClick={() => void check()} disabled={loading || !code.trim()}>
                {loading ? '...' : 'Verificar'}
              </Button>
            </Stack>
          </CardContent>
        </Card>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}

        {loading && <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress /></Box>}

        {family && (
          <Card variant="outlined">
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                <Typography variant="h6" fontWeight={800}>{family.responsibleName}</Typography>
                <Chip
                  size="small"
                  color={status === 'ATENDIDA' ? 'success' : status === 'EM_ATENDIMENTO' ? 'info' : 'primary'}
                  label={STATUS_LABELS[status] || status}
                />
              </Stack>
              <Typography sx={{ mt: 1 }}>CPF: {family.cpf}</Typography>
              {family.benefitSlotTime && (
                <Typography fontWeight={700} color="primary">
                  🕒 Horário designado: {family.benefitSlotTime}h
                </Typography>
              )}
              <Typography>Telefone: {family.phone || '-'}</Typography>
              {family.email && <Typography>E-mail: {family.email}</Typography>}
              <Typography>
                {family.householdSize} pessoas na família · Renda:{' '}
                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
                  .format(Number(family.totalIncome))}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Endereço: {family.address || '-'}
              </Typography>
              {(family.benefitCheckedInAt || family.benefitDeliveredAt) && (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {family.benefitCheckedInAt && (
                    <>📥 Entrada na fila: {formatDateTime(family.benefitCheckedInAt)} · </>
                  )}
                  {family.benefitDeliveredAt && (
                    <>📤 Saída (beneficiada): {formatDateTime(family.benefitDeliveredAt)}</>
                  )}
                </Typography>
              )}
              {status === 'ATENDIDA' && (
                <Alert severity="success" sx={{ mt: 2 }} icon={<CheckCircleIcon />}>
                  Esta família já foi atendida e marcada como beneficiada.
                </Alert>
              )}
              {canCheckin && (
                <Button
                  variant="contained" color="primary" fullWidth sx={{ mt: 2, fontWeight: 700 }}
                  onClick={() => void act('checkin')}
                  disabled={acting}
                >
                  {acting ? 'Registrando…' : 'Check-in — iniciar atendimento'}
                </Button>
              )}
              {status === 'EM_ATENDIMENTO' && (
                <Button
                  variant="contained" color="success" fullWidth sx={{ mt: 2, fontWeight: 700 }}
                  onClick={() => void act('complete')}
                  disabled={acting}
                >
                  {acting ? 'Registrando…' : 'Concluir — marcar como beneficiada'}
                </Button>
              )}
              {status === 'CONTEMPLADA' && (
                <>
                  <Button
                    variant="contained" color="primary" fullWidth sx={{ mt: 2, fontWeight: 700 }}
                    onClick={() => void act('checkin')}
                    disabled={acting}
                  >
                    {acting ? 'Registrando…' : 'Check-in — iniciar atendimento'}
                  </Button>
                  <Button
                    variant="outlined" color="success" fullWidth sx={{ mt: 1, fontWeight: 700 }}
                    onClick={() => void act('complete')}
                    disabled={acting}
                  >
                    {acting ? 'Registrando…' : 'Concluir direto — beneficiada'}
                  </Button>
                </>
              )}
              <Button
                variant="outlined" color="primary" fullWidth sx={{ mt: 2, fontWeight: 700 }}
                startIcon={<QrCodeScannerIcon />}
                onClick={nextFamily}
              >
                {status === 'ATENDIDA' ? 'Próxima família' : 'Escanear próxima'}
              </Button>
            </CardContent>
          </Card>
        )}
      </Container>
    </Box>
  )
}

export default BenefitScanPage
