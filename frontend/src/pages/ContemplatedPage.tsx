import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  Grid,
  IconButton,
  Paper,
  Select,
  MenuItem,
  Stack,
  Switch,
  Table,

  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material'
import SendIcon from '@mui/icons-material/Send'
import DownloadIcon from '@mui/icons-material/Download'
import VisibilityIcon from '@mui/icons-material/Visibility'
import PhoneIcon from '@mui/icons-material/Phone'
import PageShell from '../components/PageShell'
import FamilyDetails from '../components/FamilyDetails'
import FamilyForm from '../components/FamilyForm'
import { useAuth } from '../auth/AuthContext'
import familyService, { BenefitQrSendItem } from '../services/familyService'
import { Family } from '../types/family'
import { getApiErrorMessage } from '../utils/apiError'

const STATUS_LABELS: Record<string, string> = {
  CONTEMPLADA: 'Contemplada',
  EM_ATENDIMENTO: 'Em atendimento',
  ATENDIDA: 'Beneficiada',
}

const STATUS_COLORS: Record<string, 'warning' | 'info' | 'success'> = {
  CONTEMPLADA: 'warning',
  EM_ATENDIMENTO: 'info',
  ATENDIDA: 'success',
}

// Horários válidos do evento: 09:00–18:45 de 15 em 15, mais 19:00 (coringa).
const SLOT_OPTIONS: string[] = (() => {
  const pad = (n: number) => String(n).padStart(2, '0')
  const opts: string[] = []
  for (let h = 9; h <= 18; h++) {
    for (const m of [0, 15, 30, 45]) opts.push(`${pad(h)}:${pad(m)}`)
  }
  opts.push('19:00')
  return opts
})()

// Famílias contempladas do ciclo: envio em massa do QR Code por
// WhatsApp/e-mail, lista de quem precisa de ligação (sem WhatsApp)
// e marcação de prioridade para os primeiros horários da entrega.
function ContemplatedPage() {
  const { user } = useAuth()
  const [families, setFamilies] = useState<Family[]>([])
  const [detailsFamily, setDetailsFamily] = useState<Family | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [sendResults, setSendResults] = useState<Map<number, BenefitQrSendItem>>(new Map())
  const [onlyPending, setOnlyPending] = useState(true)
  const [assigning, setAssigning] = useState(false)
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async () => {
    try {
      setFamilies(await familyService.contemplated())
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível carregar as famílias contempladas.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const visible = useMemo(() => {
    const list = onlyPending ? families.filter((f) => f.status !== 'ATENDIDA') : families
    return [...list].sort((a, b) =>
      (a.benefitSlotTime ?? '99:99').localeCompare(b.benefitSlotTime ?? '99:99')
      || a.responsibleName.localeCompare(b.responsibleName, 'pt-BR'))
  }, [families, onlyPending])

  const contemplatedCount = families.filter((f) => f.status === 'CONTEMPLADA').length
  const inServiceCount = families.filter((f) => f.status === 'EM_ATENDIMENTO').length
  const attendedCount = families.filter((f) => f.status === 'ATENDIDA').length
  const peopleCount = families.reduce((sum, f) => sum + (f.householdSize ?? 0), 0)
  const earlyCount = families.filter((f) => f.benefitEarlySlot).length
  const confirmedCount = families.filter((f) => f.benefitConfirmedAt).length
  const withoutPhone = families.filter((f) => !f.phone?.trim())
  const withoutQr = families.filter((f) => !f.benefitCodeSentAt && f.status !== 'ATENDIDA')

  const toggleSelect = (id: number) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    setSelected((current) =>
      current.size === visible.length ? new Set() : new Set(visible.map((f) => f.id)),
    )
  }

  const sendQr = async () => {
    if (selected.size === 0 || sending) return
    setSending(true)
    setError('')
    setMessage('')
    try {
      // Envia na ordem da lista (horário da entrega, 09:00 primeiro)
      const order = new Map(visible.map((f, i) => [f.id, i]))
      const ids = Array.from(selected).sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
      const results = await familyService.sendBenefitQr(ids)
      const map = new Map<number, BenefitQrSendItem>()
      results.forEach((r) => map.set(r.familyId, r))
      setSendResults(map)
      const ok = results.filter((r) => r.whatsappQueued || r.emailSent).length
      setMessage(`${ok} de ${results.length} família(s) receberam o QR Code por WhatsApp ou e-mail. Confira abaixo quem ficou de fora.`)
      await load()
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível enviar os QR Codes.'))
    } finally {
      setSending(false)
    }
  }

  const assignSlots = async () => {
    if (assigning) return
    setAssigning(true)
    setError('')
    setMessage('')
    try {
      const updated = await familyService.assignBenefitSlots()
      const byId = new Map(updated.map((f) => [f.id, f]))
      setFamilies((current) => current.map((f) => byId.get(f.id) ?? f))
      setMessage(`${updated.length} família(s) com horário atribuído. Confira a coluna "Horário" antes de enviar os QR Codes.`)
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível atribuir os horários.'))
    } finally {
      setAssigning(false)
    }
  }

  const exportExcel = async () => {
    if (exporting) return
    setExporting(true)
    setError('')
    try {
      const blob = await familyService.exportContemplatedWorkbook()
      if (!blob.type.includes('spreadsheetml')) {
        const text = await blob.text()
        throw new Error(text.slice(0, 200) || 'Resposta inválida do servidor.')
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `contempladas-${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível exportar a planilha.'))
    } finally {
      setExporting(false)
    }
  }

  const updateSlot = async (family: Family, time: string) => {
    if (time) {
      const minute = Number(time.slice(3, 5))
      if (minute % 15 !== 0) {
        setError('Horário inválido: use apenas :00, :15, :30 ou :45.')
        return
      }
    }
    try {
      const updated = await familyService.setBenefitSlot(family.id, time || null)
      setFamilies((current) => current.map((f) => (f.id === updated.id ? updated : f)))
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível salvar o horário.'))
    }
  }

  const handleView = async (family: Family) => {
    try {
      const details = await familyService.getById(family.id)
      setDetailsFamily(details)
      setDetailsOpen(true)
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível abrir os detalhes da família.'))
    }
  }

  const handleDetailsEdit = () => {
    setDetailsOpen(false)
    setFormOpen(true)
  }

  const toggleEarlySlot = async (family: Family) => {
    try {
      const updated = await familyService.setEarlySlot(family.id, !family.benefitEarlySlot)
      setFamilies((current) => current.map((f) => (f.id === updated.id ? updated : f)))
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível alterar a prioridade de horário.'))
    }
  }

  const toggleConfirmed = async (family: Family) => {
    try {
      const updated = await familyService.setBenefitConfirmed(family.id, !family.benefitConfirmedAt)
      setFamilies((current) => current.map((f) => (f.id === updated.id ? updated : f)))
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível registrar a confirmação.'))
    }
  }

  const sendFailed = useMemo(
    () => Array.from(sendResults.values()).filter((r) => !r.whatsappQueued && !r.emailSent),
    [sendResults],
  )

  return (
    <PageShell title="Famílias Contempladas">
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Quem entrou no benefício neste ciclo. Clique em "Atribuir horários" para montar a tabela do dia
        (manhã reservada a quem tem prioridade, demais a partir das 11h), confira/ajuste a coluna "Horário"
        e então selecione e envie o QR Code por WhatsApp e e-mail. Quem não receber precisa de ligação.
        Quando a família responder confirmando, marque "Confirmou?" — quem não confirmar até amanhã à tarde perde a vaga.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5">{contemplatedCount}</Typography><Typography variant="body2" color="text.secondary">Contempladas</Typography></Paper>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5">{inServiceCount}</Typography><Typography variant="body2" color="text.secondary">Em atendimento</Typography></Paper>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5">{attendedCount}</Typography><Typography variant="body2" color="text.secondary">Beneficiadas</Typography></Paper>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5">{peopleCount}</Typography><Typography variant="body2" color="text.secondary">Pessoas nessas famílias</Typography></Paper>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5" color={withoutQr.length ? 'warning.main' : 'success.main'}>{withoutQr.length}</Typography><Typography variant="body2" color="text.secondary">Sem QR enviado</Typography></Paper>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5" color={earlyCount ? 'primary.main' : 'text.secondary'}>{earlyCount}</Typography><Typography variant="body2" color="text.secondary">Prioridade de horário</Typography></Paper>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <Paper sx={{ p: 2, textAlign: 'center' }}><Typography variant="h5" color={confirmedCount ? 'success.main' : 'warning.main'}>{confirmedCount}</Typography><Typography variant="body2" color="text.secondary">Confirmaram presença</Typography></Paper>
        </Grid>
      </Grid>

      {withoutPhone.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }} icon={<PhoneIcon />}>
          <strong>{withoutPhone.length} família(s) sem telefone cadastrado</strong> — vão precisar de ligação ou cadastro do contato:
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {withoutPhone.map((f) => <li key={f.id}>{f.responsibleName}</li>)}
          </Box>
        </Alert>
      )}

      {sendFailed.length > 0 && (
        <Alert severity="error" sx={{ mb: 2 }}>
          <strong>{sendFailed.length} envio(s) falharam</strong> — sem WhatsApp ou e-mail. Ligar para estas famílias:
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {sendFailed.map((r) => {
              const f = families.find((x) => x.id === r.familyId)
              return <li key={r.familyId}>{f?.responsibleName ?? `#${r.familyId}`} — {f?.phone ?? 'sem telefone'} {r.whatsappError ? `(${r.whatsappError})` : ''}</li>
            })}
          </Box>
        </Alert>
      )}

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ mb: 2 }} flexWrap="wrap">
          <Typography variant="h6" sx={{ flexGrow: 1 }}>Famílias contempladas ({visible.length})</Typography>
          <FormControlLabel
            control={<Checkbox checked={selected.size === visible.length && visible.length > 0} indeterminate={selected.size > 0 && selected.size < visible.length} onChange={toggleAll} />}
            label="Selecionar todas"
          />
          <FormControlLabel
            control={<Switch checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} size="small" />}
            label="Só pendentes de entrega"
          />
          <Button
            variant="outlined"
            onClick={assignSlots}
            disabled={assigning || contemplatedCount + inServiceCount === 0}
          >
            {assigning ? 'Atribuindo…' : 'Atribuir horários'}
          </Button>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            onClick={exportExcel}
            disabled={exporting}
          >
            {exporting ? 'Exportando…' : 'Excel'}
          </Button>
          <Button
            variant="contained"
            startIcon={sending ? <CircularProgress size={20} color="inherit" /> : <SendIcon />}
            onClick={sendQr}
            disabled={selected.size === 0 || sending}
          >
            Enviar QR ({selected.size})
          </Button>
        </Stack>

        {loading ? (
          <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress /></Box>
        ) : visible.length === 0 ? (
          <Alert severity="info">Nenhuma família contemplada ainda. Marque famílias como contempladas em Famílias → detalhe → "Contemplar agora".</Alert>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" />
                  <TableCell>Nome</TableCell>
                  <TableCell>Telefone</TableCell>
                  <TableCell>E-mail</TableCell>
                  <TableCell align="right">Pessoas</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>QR enviado</TableCell>
                  <TableCell>Horário</TableCell>
                  <TableCell>Confirmou?</TableCell>
                  <TableCell>Prioridade</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {visible.map((f) => {
                  const result = sendResults.get(f.id)
                  return (
                    <TableRow key={f.id} hover selected={selected.has(f.id)}>
                      <TableCell padding="checkbox">
                        <Checkbox checked={selected.has(f.id)} onChange={() => toggleSelect(f.id)} />
                      </TableCell>
                      <TableCell>
                        {f.responsibleName}
                        {f.benefitEarlySlot && <Chip size="small" color="primary" variant="outlined" label="1º horário" sx={{ ml: 1 }} />}
                      </TableCell>
                      <TableCell>{f.phone ?? '—'}</TableCell>
                      <TableCell>{f.email ?? '—'}</TableCell>
                      <TableCell align="right">{f.householdSize}</TableCell>
                      <TableCell><Chip size="small" color={STATUS_COLORS[f.status] ?? 'default'} label={STATUS_LABELS[f.status] ?? f.status} /></TableCell>
                      <TableCell>
                        {f.benefitCodeSentAt
                          ? <Chip size="small" color="success" variant="outlined" label="Enviado" />
                          : <Chip size="small" color="warning" variant="outlined" label="Pendente" />}
                        {result && (
                          <Typography variant="caption" display="block" color={result.whatsappQueued || result.emailSent ? 'success.main' : 'error.main'}>
                            {result.whatsappQueued ? 'Zap ✓' : ''}{result.whatsappQueued && result.emailSent ? ' · ' : ''}{result.emailSent ? 'E-mail ✓' : ''}
                            {!result.whatsappQueued && result.whatsappError ? ` Zap: ${result.whatsappError}` : ''}
                            {!result.emailSent && result.emailError ? ` E-mail: ${result.emailError}` : ''}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Select
                          size="small"
                          displayEmpty
                          value={f.benefitSlotTime ?? ''}
                          onChange={(e) => void updateSlot(f, e.target.value)}
                          renderValue={(value) => (value ? `${value}h` : '—')}
                          sx={{ minWidth: 92 }}
                        >
                          <MenuItem value="">Sem horário</MenuItem>
                          {SLOT_OPTIONS.map((time) => (
                            <MenuItem key={time} value={time}>{time}h</MenuItem>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell>
                        {f.benefitConfirmedAt ? (
                          <Chip size="small" color="success" label="Confirmou ✓" />
                        ) : (
                          <Button size="small" variant="outlined" onClick={() => void toggleConfirmed(f)}>
                            Marcar
                          </Button>
                        )}
                      </TableCell>
                      <TableCell>
                        <Tooltip title={f.benefitEarlySlot ? 'Remover prioridade de horário' : 'Marcar para os primeiros horários (ex.: sem WhatsApp)'}>
                          <Switch
                            size="small"
                            checked={!!f.benefitEarlySlot}
                            onChange={() => void toggleEarlySlot(f)}
                          />
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <IconButton size="small" onClick={() => void handleView(f)} aria-label="Ver família">
                          <VisibilityIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <FamilyDetails
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        family={detailsFamily}
        onEdit={handleDetailsEdit}
        onUpdated={() => void load()}
        userRoles={user?.roles || []}
      />

      <FamilyForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSuccess={() => { setFormOpen(false); void load() }}
        family={detailsFamily}
      />
    </PageShell>
  )
}

export default ContemplatedPage
