import { useEffect, useState } from 'react'
import {
  Alert,
  AppBar,
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material'
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun'
import DirectionsWalkIcon from '@mui/icons-material/DirectionsWalk'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import MapIcon from '@mui/icons-material/Map'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import QrCode2Icon from '@mui/icons-material/QrCode2'
import AccountBalanceIcon from '@mui/icons-material/AccountBalance'
import CreditCardIcon from '@mui/icons-material/CreditCard'
import HowToRegIcon from '@mui/icons-material/HowToReg'
import EventAvailableIcon from '@mui/icons-material/EventAvailable'
import CardGiftcardIcon from '@mui/icons-material/CardGiftcard'
import { useNavigate, useSearchParams } from 'react-router-dom'
import runService, { RunInfo, RunRegistration, RunStatus } from '../services/runService'
import { getApiErrorMessage } from '../utils/apiError'

const SHIRT_SIZES = ['P', 'M', 'G', 'GG']

const EVENT_DATE = new Date('2026-12-13T08:00:00-03:00')

function daysUntilEvent(): number {
  return Math.max(0, Math.ceil((EVENT_DATE.getTime() - Date.now()) / 86400000))
}

function fmtBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function RumPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const inviteToken = searchParams.get('invite') || undefined
  const [info, setInfo] = useState<RunInfo | null>(null)
  const [open, setOpen] = useState<string | null>(null) // modalidade escolhida
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [shirtSize, setShirtSize] = useState('')
  const [extraDonation, setExtraDonation] = useState('')
  const [method, setMethod] = useState<'PIX' | 'CARTAO'>('PIX')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [registration, setRegistration] = useState<RunRegistration | null>(null)
  const [status, setStatus] = useState<RunStatus | null>(null)

  useEffect(() => {
    runService.info().then(setInfo).catch(() => {})
  }, [])

  // Depois de inscrito, verifica o status periodicamente até confirmar.
  useEffect(() => {
    if (!registration || status?.status === 'PAGA') return
    const timer = setInterval(async () => {
      try {
        setStatus(await runService.status(registration.id, registration.accessKey))
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 5000)
    return () => clearInterval(timer)
  }, [registration, status?.status])

  const paused = Boolean(info?.registrationsPaused) && !inviteToken

  const openDialog = (modality: string) => {
    if (paused) return
    setOpen(modality)
    setError('')
    setRegistration(null)
    setStatus(null)
    setName(''); setEmail(''); setPhone(''); setShirtSize(''); setExtraDonation('')
    setMethod('PIX')
  }

  const submit = async () => {
    if (!open || paused) return
    if (!name.trim()) { setError('Informe seu nome completo.'); return }
    if (!email.trim()) { setError('Informe seu e-mail — ele recebe o QR code de retirada do kit.'); return }
    if (!phone.trim()) { setError('Informe telefone/WhatsApp — por ele enviaremos os avisos da retirada do kit.'); return }
    if (!birthDate) { setError('Informe sua data de nascimento — a inscrição é exclusiva para maiores de 18 anos.'); return }
    if (!shirtSize) { setError('Escolha o tamanho da camisa — o kit é entregue no evento.'); return }
    const birth = new Date(birthDate + 'T12:00:00')
    const age = (Date.now() - birth.getTime()) / (365.25 * 24 * 3600 * 1000)
    if (!Number.isFinite(age) || age < 18 || age > 120) { setError('A corrida e a caminhada são exclusivas para maiores de 18 anos.'); return }
    setSending(true)
    setError('')
    try {
      const extra = Number(extraDonation.replace(',', '.'))
      const created = await runService.register({
        fullName: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        birthDate,
        modality: open,
        shirtSize,
        paymentMethod: method,
        ...(Number.isFinite(extra) && extra > 0 ? { extraDonation: extra } : {}),
        ...(inviteToken ? { inviteToken } : {}),
      })
      setRegistration(created)
      if (created.checkoutUrl) {
        window.location.href = created.checkoutUrl
      }
    } catch (submitError) {
      setError(getApiErrorMessage(submitError, 'Não foi possível registrar a inscrição.'))
    } finally {
      setSending(false)
    }
  }

  const copyPix = () => {
    if (!registration?.pixCode) return
    if (navigator.clipboard) {
      navigator.clipboard.writeText(registration.pixCode).catch(() => fallbackCopy(registration.pixCode!))
    } else {
      fallbackCopy(registration.pixCode)
    }
  }

  // HTTP fora de localhost não tem clipboard API — fallback com textarea
  const fallbackCopy = (text: string) => {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    try { document.execCommand('copy') } catch { /* usuário copia manualmente */ }
    document.body.removeChild(area)
  }

  const paid = status?.status === 'PAGA'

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
            MERCADO SOLIDÁRIO RUN
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
        </Toolbar>
      </AppBar>

      {/* Cartaz oficial */}
      <Box sx={{ bgcolor: '#1B2A6B', pt: 3, pb: { xs: 3, md: 4 }, textAlign: 'center' }}>
        <Box
          component="img"
          src="/rum-principal-horizontal.jpg"
          alt="Cartaz oficial Mercado Solidário Run — 13 de dezembro — 3KM caminhada e 7KM corrida"
          sx={{
            display: { xs: 'none', md: 'block' },
            mx: 'auto', maxWidth: 980, width: '100%', borderRadius: 3,
            boxShadow: '0 18px 50px rgba(0,0,0,.45)',
          }}
        />
        <Box
          component="img"
          src="/rum-principal-vertical.jpg"
          alt="Cartaz oficial Mercado Solidário Run — 13 de dezembro — 3KM caminhada e 7KM corrida"
          sx={{
            display: { xs: 'block', md: 'none' },
            mx: 'auto', maxWidth: 420, width: '92%', borderRadius: 3,
            boxShadow: '0 18px 50px rgba(0,0,0,.45)',
          }}
        />
      </Box>

      <Box
        sx={{
          bgcolor: '#1B2A6B', color: '#FFFFFF', pb: { xs: 7, md: 9 },
          textAlign: 'center', px: 2,
        }}
      >
        <Typography
          variant="h4" component="h1"
          sx={{ color: '#FFC42E', fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase' }}
        >
          Corra por um propósito maior
        </Typography>
        <Typography sx={{ color: '#EAF0FF', mt: 1, fontSize: '1.1rem' }}>
          <strong>13 de dezembro</strong> · Kit do atleta: camisa + medalha ·{' '}
          <strong>{info ? fmtBRL(info.amount) : 'R$ 100,00'}</strong> por inscrição · <strong>A partir de 18 anos</strong>
        </Typography>
        <Typography sx={{ color: '#EAF0FF', mt: 0.5 }}>
          100% da arrecadação revertida para o Mercado Solidário.
        </Typography>
        <Paper
          elevation={0}
          sx={{
            display: 'inline-flex', alignItems: 'center', gap: 1.5, mt: 2.5,
            px: 3, py: 1.5, borderRadius: 99, bgcolor: 'rgba(255,255,255,.12)',
            border: '1px solid rgba(255,255,255,.25)',
          }}
        >
          <EventAvailableIcon sx={{ color: '#FFC42E' }} />
          <Typography sx={{ color: '#FFFFFF', fontWeight: 700 }}>
            {daysUntilEvent() > 0
              ? `${daysUntilEvent()} ${daysUntilEvent() === 1 ? 'dia' : 'dias'} para a largada`
              : 'É hoje! Bom corrida!'}
          </Typography>
        </Paper>
      </Box>

      <Container maxWidth="md" sx={{ py: { xs: 6, md: 8 } }}>
        <Typography variant="h4" component="h2" sx={{ color: '#1B2A6B', fontWeight: 800, mb: 4, textAlign: 'center' }}>
          Escolha seu percurso
        </Typography>
        {paused && (
          <Alert severity="info" sx={{ mb: 3, textAlign: 'center' }}>
            Inscrições encerradas.
          </Alert>
        )}
        <Grid container spacing={3} justifyContent="center">
          {info?.modalities.map((modality) => (
            <Grid item xs={12} sm={6} key={modality.modality}>
              <Paper
                elevation={0}
                sx={{
                  p: 4, textAlign: 'center', height: '100%',
                  border: '1px solid #E3E8EF',
                  borderTop: modality.modality === '3KM' ? '4px solid #FFC42E' : '4px solid #19B8D2',
                  borderRadius: 3, bgcolor: '#FFFFFF',
                }}
              >
                {modality.modality === '3KM'
                  ? <DirectionsWalkIcon sx={{ fontSize: 52, color: '#FFC42E', mb: 1 }} />
                  : <DirectionsRunIcon sx={{ fontSize: 52, color: '#19B8D2', mb: 1 }} />}
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1B2A6B' }}>
                  {modality.label}
                </Typography>
                <Typography variant="body2" sx={{ color: '#44506B', mt: 1 }}>
                  {modality.remaining > 0
                    ? `${modality.remaining} de ${modality.slots} vagas disponíveis`
                    : 'Vagas esgotadas'}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={modality.slots > 0
                    ? Math.round(((modality.slots - modality.remaining) / modality.slots) * 100)
                    : 100}
                  sx={{
                    mt: 1.5, height: 8, borderRadius: 99,
                    bgcolor: '#EEF1F6',
                    '& .MuiLinearProgress-bar': {
                      bgcolor: modality.modality === '3KM' ? '#FFC42E' : '#19B8D2',
                      borderRadius: 99,
                    },
                  }}
                />
                <Button
                  variant="contained"
                  disabled={modality.remaining <= 0 || paused}
                  onClick={() => openDialog(modality.modality)}
                  sx={{
                    mt: 3, fontWeight: 700,
                    bgcolor: '#1B2A6B', '&:hover': { bgcolor: '#2E4FA3' },
                  }}
                >
                  Inscrever-se — {fmtBRL(info.amount)}
                </Button>
                {modality.modality === '7KM' && (
                  <Button
                    variant="contained"
                    startIcon={<MapIcon />}
                    onClick={() => navigate('/percurso7km')}
                    sx={{
                      mt: 1.5, fontWeight: 700, width: '100%',
                      bgcolor: '#19B8D2', '&:hover': { bgcolor: '#1490A8' },
                    }}
                  >
                    Conheça o percurso
                  </Button>
                )}
              </Paper>
            </Grid>
          )) ?? (
            <Typography sx={{ color: '#44506B' }}>Carregando modalidades…</Typography>
          )}
        </Grid>

        {/* Como funciona */}
        <Paper
          elevation={0}
          sx={{ mt: 6, p: 4, borderRadius: 3, bgcolor: '#FFFFFF', border: '1px solid #E3E8EF' }}
        >
          <Typography variant="h5" sx={{ fontWeight: 800, color: '#1B2A6B', mb: 3, textAlign: 'center' }}>
            Como funciona
          </Typography>
          <Grid container spacing={3}>
            {[
              { icon: <HowToRegIcon sx={{ fontSize: 40, color: '#FFC42E' }} />, title: '1. Inscreva-se', text: 'Escolha 3KM ou 7KM e preencha seus dados — leva menos de 1 minuto.' },
              { icon: <AccountBalanceIcon sx={{ fontSize: 40, color: '#19B8D2' }} />, title: '2. Pague', text: 'PIX ou cartão — a confirmação é automática e sua vaga fica garantida na hora.' },
              { icon: <CardGiftcardIcon sx={{ fontSize: 40, color: '#1B2A6B' }} />, title: '3. Retire o kit', text: 'No dia do evento, apresente o QR Code que chega no seu e-mail e receba camisa + medalha.' },
            ].map((step) => (
              <Grid item xs={12} sm={4} key={step.title}>
                <Stack alignItems="center" spacing={1} textAlign="center">
                  {step.icon}
                  <Typography sx={{ fontWeight: 800, color: '#1B2A6B' }}>{step.title}</Typography>
                  <Typography variant="body2" sx={{ color: '#44506B' }}>{step.text}</Typography>
                </Stack>
              </Grid>
            ))}
          </Grid>
        </Paper>

        {/* Kit do Atleta — imagem oficial chega do Pastor e entra em /rum-kit.jpg */}
        <Paper
          elevation={0}
          sx={{ mt: 6, p: 4, textAlign: 'center', borderRadius: 3, bgcolor: '#FFFFFF', border: '1px solid #E3E8EF' }}
        >
          <Typography variant="h5" sx={{ fontWeight: 800, color: '#1B2A6B', mb: 1 }}>
            Kit do Atleta
          </Typography>
          <Typography sx={{ color: '#44506B', mb: 3 }}>
            Todo inscrito recebe <strong>camisa oficial + medalha</strong>,
            em qualquer modalidade.
          </Typography>
          <Box
            component="img"
            src="/rum-kit-horizontal.jpg"
            alt="Kit do atleta Mercado Solidário Run — camisa oficial e medalha"
            sx={{
              display: { xs: 'none', md: 'block' },
              mx: 'auto', maxWidth: 720, width: '100%', borderRadius: 2,
              boxShadow: '0 12px 34px rgba(27,42,107,.18)',
            }}
          />
          <Box
            component="img"
            src="/rum-kit-vertical.jpg"
            alt="Kit do atleta Mercado Solidário Run — camisa oficial e medalha"
            sx={{
              display: { xs: 'block', md: 'none' },
              mx: 'auto', maxWidth: 380, width: '92%', borderRadius: 2,
              boxShadow: '0 12px 34px rgba(27,42,107,.18)',
            }}
          />
        </Paper>

        <Paper
          elevation={0}
          sx={{ mt: 6, p: 4, textAlign: 'center', borderRadius: 3, bgcolor: '#FFF6D6', border: '2px solid #FFC42E' }}
        >
          <EmojiEventsIcon sx={{ color: '#19B8D2', mr: 1, verticalAlign: 'middle' }} />
          <Typography variant="h6" component="span" sx={{ fontWeight: 800, color: '#1B2A6B' }}>
            Seus passos alimentam sonhos e transformam realidades.
          </Typography>
          <Typography sx={{ color: '#44506B', mt: 1 }}>
            Esta corrida foi criada para ajudar uma causa maior: <strong>toda a arrecadação</strong> —
            inscrições, doações extras e patrocínios — vira recurso do Mercado Solidário e ajuda a
            alcançar a meta de <strong>500 famílias assistidas em 2026</strong>. Corra com a gente
            e seja parte dessa corrente do bem.
          </Typography>
        </Paper>
      </Container>

      <Box component="footer" sx={{ bgcolor: '#1B2A6B', color: '#EAF0FF', py: 3, textAlign: 'center' }}>
        <Typography variant="body2">Mercado Solidário Petrópolis — 2026</Typography>
      </Box>

      {/* Diálogo de inscrição */}
      <Dialog open={open !== null} onClose={() => !sending && setOpen(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, color: '#1B2A6B' }}>
          Inscrição {open === '3KM' ? '3 km — caminhada' : '7 km — corrida'}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          {registration && paid ? (
            <>
              <Alert severity="success" icon={<CheckCircleIcon />}>
                <strong>Inscrição confirmada!</strong> Pagamento aprovado —
                inscrição nº {registration.id}. Nos vemos no dia 13 de dezembro!
              </Alert>
              {status?.checkinCode && (
                <Button
                  variant="contained"
                  onClick={() => navigate(`/run/verificar/${status.checkinCode}`)}
                  sx={{ bgcolor: '#1B2A6B', '&:hover': { bgcolor: '#2E4FA3' }, fontWeight: 700 }}
                >
                  Ver meu QR de retirada do kit
                </Button>
              )}
            </>
          ) : registration ? (
            <>
              <Alert severity="info">
                Inscrição criada! Pague para confirmar sua vaga.
              </Alert>
              {registration.pixCode ? (
                <>
                  <Typography variant="body2" sx={{ color: '#44506B' }}>
                    PIX de <strong>{fmtBRL(registration.totalCharged)}</strong> — aponte a
                    câmera no QR ou copie o código e pague no app do seu banco.
                  </Typography>
                  {registration.pixQrUri && (
                    <Box
                      component="img"
                      src={registration.pixQrUri}
                      alt={`QR Code PIX de ${fmtBRL(registration.totalCharged)}`}
                      sx={{ mx: 'auto', width: 200, height: 200, borderRadius: 2, border: '1px solid #E3E8EF' }}
                    />
                  )}
                  <TextField
                    fullWidth
                    multiline
                    rows={3}
                    label="Código PIX (segure para selecionar e copiar)"
                    value={registration.pixCode}
                    InputProps={{ readOnly: true }}
                    inputProps={{ style: { fontSize: 12 } }}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button startIcon={<ContentCopyIcon />} onClick={copyPix} variant="outlined" fullWidth>
                    Copiar código PIX
                  </Button>
                  <Typography variant="caption" sx={{ color: '#44506B' }}>
                    Após pagar, envie o comprovante — a equipe confirma e sua vaga fica garantida.
                  </Typography>
                </>
              ) : registration.paymentMethod === 'CARTAO' ? (
                <>
                  <Typography variant="body2" sx={{ color: '#44506B' }}>
                    Inscrição registrada! Total a pagar no cartão:{' '}
                    <strong>{fmtBRL(registration.totalCharged)}</strong> (inclui taxa de
                    R$ 7,00 do Mercado Pago). O pagamento por cartão está temporariamente
                    indisponível — assim que normalizado, enviaremos um link de pagamento
                    para seu e-mail/WhatsApp. Após a confirmação, o QR code para check-in
                    do kit será enviado.
                  </Typography>
                </>
              ) : (
                <Typography variant="body2" sx={{ color: '#44506B' }}>
                  Total: {fmtBRL(registration.totalCharged)}. A confirmação é manual —
                  pague pela chave PIX oficial do projeto e aguarde a equipe confirmar.
                </Typography>
              )}
            </>
          ) : (
            <>
              {info && (
                <Typography variant="body2" sx={{ color: '#44506B' }}>
                  Inscrição: <strong>{fmtBRL(info.amount)}</strong> — inclui camisa e medalha.
                </Typography>
              )}
              <Alert severity="warning" sx={{ py: 0 }}>
                Inscrições exclusivas para <strong>maiores de 18 anos</strong> — informe a data de nascimento.
              </Alert>
              <TextField required fullWidth label="Nome completo" value={name}
                onChange={(e) => setName(e.target.value)} />
              <TextField required fullWidth label="E-mail" type="email" value={email}
                onChange={(e) => setEmail(e.target.value)}
                helperText="Obrigatório — o QR code de retirada do kit é enviado para este e-mail." />
              <TextField required fullWidth label="Telefone/WhatsApp" value={phone}
                onChange={(e) => setPhone(e.target.value)}
                helperText="Obrigatório — por ele enviaremos os avisos da corrida e da retirada do kit." />
              <TextField required fullWidth label="Data de nascimento" type="date" value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: new Date().toISOString().slice(0, 10) }}
                helperText="A inscrição é exclusiva para maiores de 18 anos." />
              <TextField
                required fullWidth select label="Tamanho da camisa" value={shirtSize}
                onChange={(e) => setShirtSize(e.target.value)}
                SelectProps={{ native: true }}
              >
                <option value="">Escolha…</option>
                {SHIRT_SIZES.map((size) => (
                  <option key={size} value={size} disabled={size === 'P'}>
                    {size}{size === 'P' ? ' — esgotado' : ''}
                  </option>
                ))}
              </TextField>
              <TextField
                fullWidth type="number" label="Doação extra (opcional, em R$)"
                value={extraDonation}
                onChange={(e) => setExtraDonation(e.target.value)}
                inputProps={{ min: 0, step: 1 }}
                helperText="Quer ajudar além da inscrição? Some um valor aqui — 100% vai para as famílias."
              />
              <Grid container spacing={1}>
                {([
                  { key: 'PIX' as const, icon: <QrCode2Icon />, label: 'PIX', hint: 'Confirmação na hora' },
                  { key: 'CARTAO' as const, icon: <CreditCardIcon />, label: 'Cartão', hint: '+ R$ 7,00 de taxa' },
                ]).map((opt) => (
                  <Grid item xs={6} key={opt.key}>
                    <Paper
                      elevation={0}
                      onClick={() => setMethod(opt.key)}
                      sx={{
                        p: 1.5, textAlign: 'center', cursor: 'pointer', height: '100%',
                        border: method === opt.key ? '2px solid #1B2A6B' : '1px solid #E3E8EF',
                        borderRadius: 2, bgcolor: method === opt.key ? '#F4F7FF' : '#FFFFFF',
                        transition: 'border-color .15s, background .15s',
                        '&:hover': { borderColor: '#1B2A6B' },
                      }}
                    >
                      <Box sx={{ color: method === opt.key ? '#1B2A6B' : '#44506B', display: 'flex', justifyContent: 'center' }}>
                        {opt.icon}
                      </Box>
                      <Typography sx={{ fontWeight: 800, color: '#1B2A6B', mt: 0.5 }}>{opt.label}</Typography>
                      <Typography variant="caption" sx={{ color: '#44506B' }}>{opt.hint}</Typography>
                    </Paper>
                  </Grid>
                ))}
              </Grid>
              {method === 'CARTAO' && info && (
                <Typography variant="body2" sx={{ color: '#44506B' }}>
                  Inscrição {fmtBRL(info.amount + (Number(extraDonation) || 0))} + taxa de
                  cartão <strong>R$ 7,00</strong> (cobre a taxa cobrada pelo Mercado Pago)
                  {' '}= total <strong>{fmtBRL(info.amount + (Number(extraDonation) || 0) + 7)}</strong>
                </Typography>
              )}
              {info && !info.cardEnabled && (
                <Alert severity="info" sx={{ py: 0 }}>
                  Pagamento por cartão temporariamente indisponível — sua inscrição
                  ficará <strong>pendente</strong> até a normalização. Assim que
                  normalizado, enviaremos um link de pagamento para seu e-mail/WhatsApp.
                  Após a confirmação, o QR code para check-in do kit será enviado.
                </Alert>
              )}
              {error && <Alert severity="error">{error}</Alert>}
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {registration ? (
            <Button onClick={() => setOpen(null)} variant="contained">Fechar</Button>
          ) : (
            <>
              <Button onClick={() => setOpen(null)} disabled={sending}>Cancelar</Button>
              <Button onClick={() => void submit()} variant="contained" disabled={sending}>
                {sending ? 'Registrando…' : 'Confirmar inscrição'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default RumPage
