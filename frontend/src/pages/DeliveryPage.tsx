import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import PageShell from '../components/PageShell'
import familyService from '../services/familyService'
import stockService, { Product } from '../services/stockService'
import { Family } from '../types/family'
import { getApiErrorMessage } from '../utils/apiError'

// Kit fim de ano: bipar OVO BCO (052) adiciona pão de rabanada (2 un),
// panetone, caixa de bombom e ave.
const EGG_KIT_ITEMS: Record<string, { pick: string; qty: number }[]> = {
  '052': [
    { pick: '053', qty: 2 },
    { pick: '083', qty: 1 },
    { pick: '084', qty: 1 },
    { pick: '085', qty: 1 },
  ],
}

// Rascunho da cesta por família no navegador: sair da tela, atualizar a
// página ou trocar de família não perde o que já foi bipado.
const DRAFT_KEY = 'cesta-rascunhos'
const DRAFT_TTL = 6 * 60 * 60 * 1000

type BasketDrafts = Record<number, { quantities: Record<number, string>; savedAt: number }>

const loadDrafts = (): BasketDrafts => {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') as BasketDrafts
  } catch {
    return {}
  }
}

const persistDrafts = (drafts: BasketDrafts) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts))
  } catch {
    // armazenamento cheio — segue sem rascunho
  }
}

// Tela de entrega do dia da corrida: mostra a fila de famílias que já
// fizeram check-in no celular (QR) e permite registrar a cesta entregue,
// ajustando apenas o que a família não levou. Confirmar baixa o estoque
// e marca a família como beneficiada.
function DeliveryPage() {
  const [queue, setQueue] = useState<Family[]>([])
  const [contemplated, setContemplated] = useState<Family[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [quantities, setQuantities] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [lastScan, setLastScan] = useState('')
  const scanBuffer = useRef('')
  const scanIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async () => {
    try {
      const [families, items, all] = await Promise.all([
        familyService.deliveryQueue(),
        stockService.listProducts(),
        familyService.contemplated(),
      ])
      setQueue(families)
      setContemplated(all)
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

  // Mapa código de barras → produto para o leitor óptico.
  const barcodeMap = useMemo(() => {
    const map = new Map<string, Product>()
    for (const p of products) {
      for (const code of [p.barcode, p.pickCode]) {
        const trimmed = (code || '').trim()
        if (!trimmed) continue
        map.set(trimmed, p)
        const digits = trimmed.replace(/\D/g, '')
        if (digits && digits !== trimmed) map.set(digits, p)
        const stripped = digits.replace(/^0+/, '')
        if (stripped && stripped !== digits) map.set(stripped, p)
      }
    }
    return map
  }, [products])

  // Itens da entrega: os que têm "quantidade por família" configurada.
  // Se nenhum estiver configurado, usa o catálogo ativo inteiro como checklist.
  const basketItems = useMemo(() => {
    const configured = products.filter((p) => p.active && (p.basketQuantity ?? 0) > 0)
    return configured.length > 0 ? configured : products.filter((p) => p.active)
  }, [products])

  // União dos itens da cesta com os bipados (produto pode não ter quantidade por família).
  const deliveryItems = useMemo(() => {
    const ids = new Set(basketItems.map((p) => p.id))
    const extras = products.filter((p) => p.active && !ids.has(p.id) && (Number(quantities[p.id]) || 0) > 0)
    return [...basketItems, ...extras]
  }, [basketItems, products, quantities])

  const selected = queue.find((f) => f.id === selectedId) ?? null

  const stats = useMemo(() => ({
    total: contemplated.length,
    benefited: contemplated.filter((f) => f.status === 'ATENDIDA').length,
    waiting: contemplated.filter((f) => f.status === 'CONTEMPLADA').length,
  }), [contemplated])

  const quantitiesInitFor = useRef<number | null>(null)
  useEffect(() => {
    if (!selected) {
      setQuantities({})
      quantitiesInitFor.current = null
      return
    }
    // A cada seleção de família zera a cesta. Quando só o catálogo recarrega
    // (poll de 15s), preserva o que já foi bipado e só garante chave dos itens novos.
    if (quantitiesInitFor.current === selected.id) {
      setQuantities((prev) => {
        const next = { ...prev }
        for (const p of basketItems) {
          if (next[p.id] === undefined) next[p.id] = '0'
        }
        return next
      })
      return
    }
    quantitiesInitFor.current = selected.id
    const draft = loadDrafts()[selected.id]?.quantities || {}
    const initial: Record<number, string> = { ...draft }
    for (const p of basketItems) {
      if (initial[p.id] === undefined) initial[p.id] = '0'
    }
    setQuantities(initial)
  }, [selected?.id, basketItems]) // eslint-disable-line react-hooks/exhaustive-deps

  // Salva o rascunho da família selecionada a cada bipagem/ajuste.
  useEffect(() => {
    if (selected == null) return
    const now = Date.now()
    const kept = Object.fromEntries(
      Object.entries(loadDrafts()).filter(([, d]) => now - d.savedAt < DRAFT_TTL).slice(-20)
    ) as BasketDrafts
    kept[selected.id] = { quantities, savedAt: now }
    persistDrafts(kept)
  }, [quantities, selected?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectFamily = (family: Family) => {
    setSelectedId(family.id)
    setMessage('')
    setError('')
    setLastScan('')
  }

  // Processa um código lido: "789123" (1 un) ou "3x789123" (3 un).
  const handleScan = useCallback((raw: string) => {
    const scanned = raw.trim()
    if (!scanned) return
    const match = scanned.match(/^(\d{1,2})\s?[xX]\s*(.+)$/)
    const qty = match ? Math.min(99, Math.max(1, parseInt(match[1], 10))) : 1
    const code = (match ? match[2] : scanned).trim()
    const product = barcodeMap.get(code) ?? barcodeMap.get(code.replace(/\D/g, ''))
    if (!product) {
      setError(`Código "${scanned}" não encontrado no estoque. Cadastre o código de barras do produto em Estoque.`)
      setLastScan(`❌ ${scanned} — não cadastrado`)
      return
    }
    const inStock = Math.max(0, Math.floor(product.currentQuantity ?? 0))
    if (inStock <= 0) {
      setError(`Sem estoque: "${product.name}" — não é possível adicionar à cesta.`)
      setLastScan(`❌ ${scanned} — sem estoque`)
      return
    }
    const entitled = product.basketQuantity ?? null
    const current = Math.max(0, Math.floor(Number(quantities[product.id]) || 0))
    let next = current + qty
    const stockCap = entitled != null && entitled > 0 ? Math.min(entitled, inStock) : inStock
    if (next > stockCap) {
      next = stockCap
      setError(entitled != null && entitled > 0 && entitled <= inStock
        ? `Limite por família atingido em "${product.name}" (${entitled} ${product.unit}).`
        : `Estoque insuficiente em "${product.name}" (restam ${inStock} ${product.unit}).`)
    } else {
      setError('')
    }
    // Kit do ovo: garante os demais itens na quantidade do kit (sem duplicar
    // o que já foi bipado manualmente).
    const kitProducts = (EGG_KIT_ITEMS[product.pickCode ?? ''] ?? [])
      .map((item) => ({
        product: products.find((p) => p.pickCode === item.pick && p.active),
        qty: item.qty,
      }))
      .filter((entry): entry is { product: Product; qty: number } => Boolean(entry.product))
    setQuantities((prev) => {
      const map = { ...prev, [product.id]: String(next) }
      for (const { product: comp, qty: compQty } of kitProducts) {
        const compCurrent = Math.max(0, Math.floor(Number(map[comp.id]) || 0))
        const compStock = Math.max(0, Math.floor(comp.currentQuantity ?? 0))
        const compEntitled = comp.basketQuantity ?? null
        const compCap = compEntitled != null && compEntitled > 0 ? Math.min(compEntitled, compStock) : compStock
        const compVal = Math.min(Math.max(compCurrent, next * compQty), compCap)
        if (compVal > 0) map[comp.id] = String(compVal)
      }
      return map
    })
    const kitNote = kitProducts.length
      ? ` + kit: ${kitProducts.map((entry) => entry.product.name).join(', ')}`
      : ''
    setLastScan(`✓ ${product.name}${kitNote} — ${next} ${product.unit}${qty > 1 ? ` (+${qty})` : ''}`)
  }, [barcodeMap, quantities, products])

  // Leitor de código de barras = teclado rápido + Enter. Ignora quando o
  // foco está num campo de texto (para não atrapalhar a digitação manual).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target && (
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' || target.isContentEditable
      )
      if (typing || saving || !selected) {
        scanBuffer.current = ''
        return
      }
      if (event.key === 'Enter') {
        const raw = scanBuffer.current
        scanBuffer.current = ''
        if (scanIdleTimer.current) clearTimeout(scanIdleTimer.current)
        if (raw.trim()) handleScan(raw)
        return
      }
      if (event.key === 'Backspace') {
        scanBuffer.current = scanBuffer.current.slice(0, -1)
        return
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        scanBuffer.current += event.key
        if (scanIdleTimer.current) clearTimeout(scanIdleTimer.current)
        scanIdleTimer.current = setTimeout(() => { scanBuffer.current = '' }, 2000)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (scanIdleTimer.current) clearTimeout(scanIdleTimer.current)
    }
  }, [selected, saving, handleScan])

  const confirmDelivery = async () => {
    if (!selected || saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const items = deliveryItems
        .map((p) => ({ productId: p.id, quantity: Math.max(0, Math.floor(Number(quantities[p.id]) || 0)) }))
        .filter((item) => item.quantity > 0)
      await familyService.deliverBenefit(selected.id, items)
      const drafts = loadDrafts()
      delete drafts[selected.id]
      persistDrafts(drafts)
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
        Famílias que já fizeram check-in pelo QR aparecem aqui, em ordem de chegada.
        Clique na família e bipe os produtos com o leitor de código de barras — ao confirmar, o estoque é baixado e a família é marcada como beneficiada.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}

      <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <Chip color="success" variant="outlined" label={`Beneficiadas: ${stats.benefited}`} />
        <Chip color="info" variant="outlined" label={`Na fila: ${queue.length}`} />
        <Chip color="warning" variant="outlined" label={`Ainda não chegaram: ${stats.waiting}`} />
        <Chip variant="outlined" label={`Total contempladas: ${stats.total}`} />
      </Stack>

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
                        secondary={`Check-in ${formatTime(family.benefitCheckedInAt)}${family.benefitSlotTime ? ` · Previsto: ${family.benefitSlotTime}` : ''}`}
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
                        {selected.benefitSlotTime ? ` · Horário previsto: ${selected.benefitSlotTime}` : ''}
                      </Typography>
                    </Box>
                    <Chip icon={<CheckCircleIcon />} color="success" variant="outlined" label="Em atendimento" />
                  </Stack>

                  <Alert severity="info" sx={{ mb: 2 }}>
                    <strong>Modo bipagem:</strong> passe o leitor de código de barras — ou simplesmente
                    <strong> digite o código do produto</strong> (001, 002...) ou o código de barras e Enter.
                    Para ajustar a quantidade use os botões <strong>− / +</strong> ao lado de cada item
                    (ou digite a quantidade + <strong>x</strong> antes, ex.: <strong>3x</strong> + código).
                    Errou? É só voltar com o <strong>−</strong>. Também dá para digitar direto no campo "Entregue".
                    {lastScan && <Typography component="div" variant="body2" sx={{ mt: 0.5 }}><strong>Último bipe:</strong> {lastScan}</Typography>}
                  </Alert>

                  {deliveryItems.length === 0 ? (
                    <Alert severity="warning">
                      Nenhum produto ativo cadastrado. Cadastre produtos e códigos de barras em Estoque.
                    </Alert>
                  ) : (
                    <>
                      <Button
                        size="small"
                        sx={{ mb: 1 }}
                        onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
                      >
                        Ir para o fim da lista ↓
                      </Button>
                      <List dense disablePadding>
                        {deliveryItems.map((p) => {
                          const entitled = p.basketQuantity ?? null
                          const delivered = Math.max(0, Math.floor(Number(quantities[p.id]) || 0))
                          const over = entitled != null && delivered > entitled ? delivered - entitled : 0
                          const stock = Math.max(0, p.currentQuantity)
                          return (
                            <ListItemButton key={p.id} disableRipple sx={{ borderRadius: 1 }}>
                              <ListItemText
                                primary={p.name}
                                secondary={over > 0
                                  ? `Direito: ${entitled} ${p.unit} · Estoque: ${stock} ${p.unit} · ⚠ acima do direito: +${over}`
                                  : `Direito: ${entitled ?? '—'} ${p.unit} · Estoque: ${stock} ${p.unit}${entitled != null ? ` · Faltam: ${Math.max(0, entitled - delivered)}` : ''}`}
                              />
                              <Stack direction="row" alignItems="center" spacing={0.5}>
                                <IconButton
                                  size="small"
                                  aria-label={`Diminuir ${p.name}`}
                                  onClick={() => setQuantities({ ...quantities, [p.id]: String(Math.max(0, delivered - 1)) })}
                                  disabled={delivered <= 0}
                                >
                                  <RemoveIcon fontSize="small" />
                                </IconButton>
                                <TextField
                                  size="small"
                                  type="number"
                                  label="Entregue"
                                  value={quantities[p.id] ?? '0'}
                                  onChange={(e) => setQuantities({ ...quantities, [p.id]: e.target.value })}
                                  inputProps={{ min: 0, step: 1, style: { width: 56, textAlign: 'center' } }}
                                  sx={{ width: 90 }}
                                />
                                <IconButton
                                  size="small"
                                  aria-label={`Aumentar ${p.name}`}
                                  onClick={() => setQuantities({ ...quantities, [p.id]: String(delivered + 1) })}
                                >
                                  <AddIcon fontSize="small" />
                                </IconButton>
                              </Stack>
                            </ListItemButton>
                          )
                        })}
                      </List>
                      <Button
                        size="small"
                        sx={{ mt: 1 }}
                        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                      >
                        ↑ Voltar ao topo
                      </Button>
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
