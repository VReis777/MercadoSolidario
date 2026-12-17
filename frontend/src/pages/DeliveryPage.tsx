import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import PageShell from '../components/PageShell'
import familyService from '../services/familyService'
import stockService, { Product } from '../services/stockService'
import { Family } from '../types/family'
import { getApiErrorMessage } from '../utils/apiError'

// Tela de entrega do dia da corrida: mostra a fila de famílias que já
// fizeram check-in no celular (QR) e permite registrar a cesta entregue,
// ajustando apenas o que a família não levou. Confirmar baixa o estoque
// e marca a família como beneficiada.
function DeliveryPage() {
  const [queue, setQueue] = useState<Family[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [quantities, setQuantities] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const [families, items] = await Promise.all([
        familyService.deliveryQueue(),
        stockService.listProducts(),
      ])
      setQueue(families)
      setProducts(items)
      setSelectedId((current) => {
        if (current != null && families.some((f) => f.id === current)) return current
        return families.length > 0 ? families[0].id : null
      })
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível carregar a fila de entrega.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const timer = setInterval(() => void load(), 15000)
    return () => clearInterval(timer)
  }, [load])

  const basketItems = useMemo(
    () => products.filter((p) => p.active && (p.basketQuantity ?? 0) > 0),
    [products],
  )

  const selected = queue.find((f) => f.id === selectedId) ?? null

  useEffect(() => {
    if (!selected) {
      setQuantities({})
      return
    }
    const initial: Record<number, string> = {}
    for (const p of basketItems) {
      const entitled = p.basketQuantity ?? 0
      initial[p.id] = String(Math.min(entitled, Math.max(0, p.currentQuantity)))
    }
    setQuantities(initial)
  }, [selected?.id, basketItems]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectFamily = (family: Family) => {
    setSelectedId(family.id)
    setMessage('')
    setError('')
  }

  const confirmDelivery = async () => {
    if (!selected || saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const items = basketItems
        .map((p) => ({ productId: p.id, quantity: Math.max(0, Math.floor(Number(quantities[p.id]) || 0)) }))
        .filter((item) => item.quantity > 0)
      await familyService.deliverBenefit(selected.id, items)
      setMessage(`Entrega registrada para ${selected.responsibleName}. Família marcada como beneficiada.`)
      setSelectedId(null)
      setQuantities({})
      await load()
      // seleciona automaticamente a próxima da fila
      const remaining = queue.filter((f) => f.id !== selected.id)
      if (remaining.length > 0) setSelectedId(remaining[0].id)
    } catch (e) {
      setError(getApiErrorMessage(e, 'Não foi possível registrar a entrega.'))
    } finally {
      setSaving(false)
    }
  }

  const formatTime = (iso?: string) => {
    if (!iso) return '—'
    const date = new Date(iso)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  }

  return (
    <PageShell title="Entrega de Beneficiados">
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Famílias que já fizeram check-in pelo QR no celular aparecem aqui, em ordem de chegada.
        Confira a cesta, ajuste só o que a família não levou e confirme — o estoque é baixado e a família é marcada como beneficiada.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}

      {loading ? (
        <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress /></Box>
      ) : (
        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            <Paper sx={{ p: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="h6">Na fila ({queue.length})</Typography>
                <Chip size="small" color="primary" variant="outlined" label="Atualiza a cada 15s" />
              </Stack>
              {queue.length === 0 ? (
                <Alert severity="info">Nenhuma família aguardando entrega. O check-in é feito pelo QR no celular.</Alert>
              ) : (
                <List dense disablePadding>
                  {queue.map((family) => (
                    <ListItemButton
                      key={family.id}
                      selected={family.id === selectedId}
                      onClick={() => selectFamily(family)}
                    >
                      <ListItemText
                        primary={family.responsibleName}
                        secondary={`Check-in ${formatTime(family.benefitCheckedInAt)}`}
                      />
                    </ListItemButton>
                  ))}
                </List>
              )}
            </Paper>
          </Grid>

          <Grid item xs={12} md={8}>
            {!selected ? (
              <Paper sx={{ p: 4, textAlign: 'center' }}>
                <Typography color="text.secondary">Selecione uma família da fila para registrar a entrega.</Typography>
              </Paper>
            ) : (
              <Card>
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" gap={1}>
                    <Box>
                      <Typography variant="h6">{selected.responsibleName}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {selected.householdSize} pessoa(s) na família · Check-in {formatTime(selected.benefitCheckedInAt)}
                      </Typography>
                    </Box>
                    <Chip icon={<CheckCircleIcon />} color="success" variant="outlined" label="Em atendimento" />
                  </Stack>

                  {basketItems.length === 0 ? (
                    <Alert severity="warning">
                      Nenhum item com "quantidade por família" configurado. Defina em Painel → Itens da cesta.
                    </Alert>
                  ) : (
                    <>
                      <Typography variant="subtitle2" sx={{ mb: 1 }}>
                        Ajuste apenas o que a família <strong>não levou</strong> — o resto já está certo.
                      </Typography>
                      <List dense disablePadding>
                        {basketItems.map((p) => {
                          const entitled = p.basketQuantity ?? 0
                          const stock = Math.max(0, p.currentQuantity)
                          return (
                            <ListItemButton key={p.id} disableRipple sx={{ borderRadius: 1 }}>
                              <ListItemText
                                primary={p.name}
                                secondary={`Direito: ${entitled} ${p.unit} · Estoque: ${stock} ${p.unit}`}
                              />
                              <TextField
                                size="small"
                                type="number"
                                label="Entregue"
                                value={quantities[p.id] ?? ''}
                                onChange={(e) => setQuantities({ ...quantities, [p.id]: e.target.value })}
                                inputProps={{ min: 0, max: entitled, step: 1, style: { width: 84, textAlign: 'center' } }}
                                sx={{ width: 110 }}
                              />
                            </ListItemButton>
                          )
                        })}
                      </List>
                      <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
                        <Button
                          variant="contained"
                          size="large"
                          onClick={confirmDelivery}
                          disabled={saving}
                          startIcon={saving ? <CircularProgress size={20} color="inherit" /> : <CheckCircleIcon />}
                        >
                          Confirmar entrega — marcar como beneficiada
                        </Button>
                      </Stack>
                    </>
                  )}
                </CardContent>
              </Card>
            )}
          </Grid>
        </Grid>
      )}
    </PageShell>
  )
}

export default DeliveryPage
