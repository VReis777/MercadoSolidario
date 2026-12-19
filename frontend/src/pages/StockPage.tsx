import { FocusEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,

  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,

  Typography,
  useMediaQuery,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import InventoryIcon from '@mui/icons-material/Inventory'
import SwapVertIcon from '@mui/icons-material/SwapVert'
import EditIcon from '@mui/icons-material/Edit'
import { useAuth } from '../auth/AuthContext'
import donationGoalService, { DonationGoalItem } from '../services/donationGoalService'
import stockService, {
  MovementRequest,
  MovementType,
  Product,
  ProductRequest,
  StockImportChange,
  StockMovement,
  StockSummary,
} from '../services/stockService'
import { getApiErrorMessage } from '../utils/apiError'


const movementLabels: Record<MovementType, string> = {
  ENTRADA_DOACAO: 'Entrada — doação de produtos',
  ENTRADA_COMPRA: 'Entrada — compra',
  AJUSTE: 'Ajuste',
  SAIDA_DISTRIBUICAO: 'Saída — distribuição',
  PERDA: 'Perda',
  DEVOLUCAO: 'Devolução',
}

const emptyProduct: ProductRequest = { name: '', category: '', unit: '', minimumQuantity: 0, barcode: '', initialQuantity: 0 }

function StockPage() {

  const { user } = useAuth()
  const isMobileDialog = useMediaQuery('(max-width:599px)')
  const canEdit = Boolean(user?.roles.some((role) => ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'].includes(role)))
  const [summary, setSummary] = useState<StockSummary | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [goalItems, setGoalItems] = useState<DonationGoalItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [productDialog, setProductDialog] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [productForm, setProductForm] = useState<ProductRequest>(emptyProduct)
  const barcodeInputRef = useRef<HTMLInputElement>(null)
  const [movementDialog, setMovementDialog] = useState(false)
  const [confirmMovement, setConfirmMovement] = useState(false)
  const [movementForm, setMovementForm] = useState<MovementRequest>({
    productId: 0,
    type: 'ENTRADA_DOACAO',
    quantity: 1,
    reason: '',
  })
  const [saving, setSaving] = useState(false)
  const [movementError, setMovementError] = useState('')
  const [confirmProduct, setConfirmProduct] = useState<Product | null>(null)
  const [showProductHistory, setShowProductHistory] = useState<number | null>(null)
  const [productHistory, setProductHistory] = useState<StockMovement[]>([])
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importPreview, setImportPreview] = useState<StockImportChange[] | null>(null)
  const [importing, setImporting] = useState(false)
  const [editMovement, setEditMovement] = useState<StockMovement | null>(null)
  const [editMovementForm, setEditMovementForm] = useState({ quantity: 1, reason: '', observation: '', barcode: '' })
  const editBarcodeRef = useRef<HTMLInputElement>(null)

  const loadStock = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [summaryResult, productResult, movementResult, goalResult] = await Promise.all([
        stockService.getSummary(),
        stockService.listProducts(),
        stockService.listMovements(),
        donationGoalService.list().catch(() => [] as DonationGoalItem[]),
      ])
      setSummary(summaryResult)
      setProducts(productResult)
      setMovements(movementResult)
      setGoalItems(goalResult)
    } catch (loadError) {
      setError(getApiErrorMessage(loadError, 'Não foi possível carregar o estoque.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStock()
  }, [loadStock])

  const exportWorkbook = async () => {
    setError('')
    try {
      const blob = await stockService.exportWorkbook()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'estoque-mercado-solidario.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } catch (exportError) {
      setError(getApiErrorMessage(exportError, 'Não foi possível exportar a planilha.'))
    }
  }

  const exportPickList = async () => {
    setError('')
    try {
      const blob = await stockService.exportPickList()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'lista-bipagem.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } catch (exportError) {
      setError(getApiErrorMessage(exportError, 'Não foi possível exportar a lista de bipagem.'))
    }
  }

  const previewImport = async (file: File) => {
    setImporting(true)
    setError('')
    try {
      setImportFile(file)
      setImportPreview(await stockService.importPreview(file))
    } catch (importError) {
      setError(getApiErrorMessage(importError, 'Não foi possível ler a planilha.'))
      setImportFile(null)
    } finally {
      setImporting(false)
    }
  }

  const confirmImport = async () => {
    if (!importFile) return
    setImporting(true)
    setError('')
    try {
      const result = await stockService.importConfirm(importFile)
      const warnings = result.warnings.length ? ` Avisos: ${result.warnings.join(' ')}` : ''
      setMessage(`${result.changed} produto(s) atualizados pela planilha.${warnings}`)
      setImportPreview(null)
      setImportFile(null)
      await loadStock()
    } catch (importError) {
      setError(getApiErrorMessage(importError, 'Não foi possível importar a planilha.'))
    } finally {
      setImporting(false)
    }
  }

  const openProductForm = (product?: Product) => {
    setEditingProduct(product || null)
    setProductForm(product
      ? { name: product.name, category: product.category || '', unit: product.unit, minimumQuantity: product.minimumQuantity, basketQuantity: product.basketQuantity, barcode: product.barcode || '' }
      : emptyProduct)
    setMovementError('')
    setProductDialog(true)
  }

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setMovementError('')
    try {
      if (editingProduct) {
        await stockService.updateProduct(editingProduct.id, productForm)
        setMessage('Produto atualizado.')
      } else {
        await stockService.createProduct(productForm)
        setMessage(productForm.initialQuantity ? 'Produto cadastrado com o estoque informado.' : 'Produto cadastrado. Registre uma entrada para adicionar quantidade.')
      }
      setProductDialog(false)
      await loadStock()
    } catch (saveError) {
      setMovementError(getApiErrorMessage(saveError, 'Não foi possível salvar o produto.'))
    } finally {
      setSaving(false)
    }
  }

  const openMovementForm = (product: Product, type: MovementType) => {
    setMovementForm({
      productId: product.id,
      type,
      quantity: 1,
      adjustmentDirection: type === 'AJUSTE' ? 'ENTRADA' : undefined,
      reason: '',
      observation: '',
    })
    setMovementError('')
    setMovementDialog(true)
  }

  const saveMovement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (movementForm.type === 'AJUSTE' || movementForm.type === 'PERDA') {
      setConfirmMovement(true)
      return
    }
    await registerMovement()
  }

  const registerMovement = async () => {
    setSaving(true)
    setMovementError('')
    try {
      await stockService.registerMovement(movementForm)
      setMessage(`${movementLabels[movementForm.type]} registrada; saldo atualizado.`)
      setMovementDialog(false)
      setConfirmMovement(false)
      await loadStock()
      if (showProductHistory !== null) await openHistory(showProductHistory)
    } catch (saveError) {
      setMovementError(getApiErrorMessage(saveError, 'Não foi possível registrar a movimentação.'))
    } finally {
      setSaving(false)
    }
  }

  const openEditMovement = (movement: StockMovement) => {
    const product = products.find((p) => p.id === movement.productId)
    setEditMovement(movement)
    setEditMovementForm({
      quantity: movement.quantity,
      reason: movement.reason || '',
      observation: movement.observation || '',
      barcode: product?.barcode || '',
    })
    setMovementError('')
  }

  const saveEditMovement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editMovement) return
    setSaving(true)
    setMovementError('')
    try {
      const product = products.find((p) => p.id === editMovement.productId)
      const barcode = (editMovementForm.barcode || '').trim()
      if (product && barcode !== (product.barcode || '')) {
        await stockService.updateProduct(product.id, {
          name: product.name,
          category: product.category || '',
          unit: product.unit,
          minimumQuantity: product.minimumQuantity,
          basketQuantity: product.basketQuantity,
          notes: product.notes,
          barcode: barcode || undefined,
        })
      }
      await stockService.updateMovement(editMovement.id, {
        quantity: editMovementForm.quantity,
        reason: editMovementForm.reason || undefined,
        observation: editMovementForm.observation || undefined,
      })
      setMessage('Movimentação atualizada; saldo ajustado.')
      setEditMovement(null)
      await loadStock()
    } catch (saveError) {
      setMovementError(getApiErrorMessage(saveError, 'Não foi possível atualizar a movimentação.'))
    } finally {
      setSaving(false)
    }
  }

  const openHistory = async (productId: number) => {
    setShowProductHistory(productId)
    try {
      setProductHistory(await stockService.listProductMovements(productId))
    } catch (historyError) {
      setError(getApiErrorMessage(historyError, 'Não foi possível carregar o histórico.'))
    }
  }

  const toggleProductStatus = async () => {
    if (!confirmProduct) return
    setSaving(true)
    try {
      await stockService.updateProductStatus(confirmProduct.id, !confirmProduct.active)
      setMessage(confirmProduct.active ? 'Produto inativado. Histórico preservado.' : 'Produto ativado.')
      setConfirmProduct(null)
      await loadStock()
    } catch (statusError) {
      setError(getApiErrorMessage(statusError, 'Não foi possível alterar o status do produto.'))
      setConfirmProduct(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5, overflowX: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
        <InventoryIcon />
        <Typography variant="h5" sx={{ flexGrow: 1 }}>Estoque</Typography>
        {canEdit && <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={() => openProductForm()}>Novo produto</Button>}
      </Box>
      <Container maxWidth="xl" sx={{ mt: 3 }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}
        {loading ? (
          <Box sx={{ py: 8, textAlign: 'center' }}><CircularProgress /></Box>
        ) : (
          <>
            <Grid container spacing={2} sx={{ mb: 3 }}>
              <Grid item xs={12} sm={6}>
                <Card><CardContent>
                  <Typography color="text.secondary">Produtos ativos</Typography>
                  <Typography variant="h3" fontWeight={800}>{summary?.activeProducts ?? 0}</Typography>
                </CardContent></Card>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Card><CardContent>
                  <Typography color="text.secondary">Com estoque baixo</Typography>
                  <Typography variant="h3" fontWeight={800} color={summary?.lowStockProducts ? 'warning.main' : 'primary.main'}>
                    {summary?.lowStockProducts ?? 0}
                  </Typography>
                </CardContent></Card>
              </Grid>
            </Grid>
            {goalItems.some((item) => item.pledgedQuantity > 0) && (
              <Card sx={{ mb: 3, border: '2px solid', borderColor: 'warning.main' }}>
                <CardContent>
                  <Typography variant="h6" color="primary" gutterBottom>
                    Prometidos a caminho — aguardando chegar à igreja
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    Confirme o recebimento em Doações; os pacotes entram no estoque e somem daqui.
                  </Typography>
                  <Grid container spacing={1}>
                    {goalItems.filter((item) => item.pledgedQuantity > 0).map((item) => {
                      const promised = Math.round(item.pledgedQuantity / item.packageSize)
                      return (
                        <Grid item xs={12} sm={6} md={4} key={item.id}>
                          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
                            <Typography fontWeight={700}>{item.name}</Typography>
                            <Typography variant="body2" color="warning.main" fontWeight={700}>
                              {promised} pacote(s) prometidos
                            </Typography>
                          </Box>
                        </Grid>
                      )
                    })}
                  </Grid>
                </CardContent>
              </Card>
            )}
            <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" gap={1} sx={{ mb: 2 }}>
              <Typography variant="h5" color="primary">Produtos</Typography>
              {canEdit && (
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" onClick={() => void exportWorkbook()}>Exportar planilha</Button>
                  <Button variant="outlined" onClick={() => void exportPickList()}>Lista de bipagem</Button>
                  <Button variant="outlined" component="label" disabled={importing}>
                    {importing ? 'Lendo...' : 'Importar planilha'}
                    <input hidden type="file" accept=".xlsx,.xls"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (file) void previewImport(file)
                      }} />
                  </Button>
                </Stack>
              )}
            </Stack>
            {products.length === 0 ? (
              <Alert severity="info">Nenhum produto cadastrado ainda.</Alert>
            ) : (
              <Grid container spacing={2}>
                {products.map((product) => (
                  <Grid item xs={12} md={6} xl={4} key={product.id}>
                    <Card>
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="h6" sx={{ overflowWrap: 'anywhere' }}>{product.name}</Typography>
                            <Typography variant="body2" color="text.secondary">{product.category || 'Sem categoria'} · {product.unit}</Typography>
                          </Box>
                          <Chip size="small" color={product.active ? 'success' : 'default'} label={product.active ? 'Ativo' : 'Inativo'} />
                        </Stack>
                        <Typography sx={{ mt: 2 }}>
                          Saldo: <strong>{product.currentQuantity} {product.unit}</strong> · Mínimo: {product.minimumQuantity} {product.unit}
                          {product.basketQuantity != null && product.basketQuantity > 0 && ` · Cesta: ${product.basketQuantity}/família`}
                          {product.barcode && ` · Cód. barras: ${product.barcode}`}
                          {product.pickCode && ` · Bip: ${product.pickCode}`}
                        </Typography>
                        {(() => {
                          const goal = goalItems.find((item) => item.productId === product.id)
                          if (!goal) return null
                          const goalPackages = Math.ceil(goal.neededQuantity / goal.packageSize)
                          const missing = Math.max(0, goalPackages - product.currentQuantity)
                          return (
                            <Typography variant="body2" fontWeight={700}
                              color={missing > 0 ? 'warning.main' : 'success.main'}>
                              Meta 500 famílias: {product.currentQuantity}/{goalPackages} pacotes
                              {missing > 0 ? ` — faltam ${missing}` : ' — meta alcançada'}
                            </Typography>
                          )
                        })()}
                        {product.lowStock && <Alert severity="warning" sx={{ mt: 1 }}>Estoque baixo</Alert>}
                        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
                          {canEdit && product.active && (
                            <>
                              <Button size="small" startIcon={<EditIcon />} onClick={() => openProductForm(product)}>Editar</Button>
                              <Button size="small" startIcon={<AddIcon />} onClick={() => openMovementForm(product, 'ENTRADA_DOACAO')}>Entrada</Button>
                              <Button size="small" startIcon={<SwapVertIcon />} onClick={() => openMovementForm(product, 'PERDA')}>Saída (perda)</Button>
                              <Button size="small" onClick={() => openMovementForm(product, 'AJUSTE')}>Ajuste</Button>
                            </>
                          )}
                          {canEdit && !product.active && (
                            <Button size="small" onClick={() => setConfirmProduct(product)}>Ativar</Button>
                          )}
                          {canEdit && product.active && (
                            <Button size="small" color="warning" onClick={() => setConfirmProduct(product)}>Inativar</Button>
                          )}
                          <Button size="small" onClick={() => void openHistory(product.id)}>Histórico</Button>
                        </Stack>
                      </CardContent>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            )}

            <Typography variant="h5" color="primary" sx={{ mt: 4, mb: 1 }}>Movimentações recentes</Typography>
            {movements.length === 0 ? (
              <Alert severity="info">Nenhuma movimentação registrada ainda.</Alert>
            ) : (
              <Grid container spacing={2}>
                {movements.slice(0, 50).map((movement) => (
                  <Grid item xs={12} md={6} xl={4} key={movement.id}>
                    <Card>
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="h6" sx={{ overflowWrap: 'anywhere' }}>{movement.productName}</Typography>
                            <Typography variant="body2" color="text.secondary">{movementLabels[movement.type]}</Typography>
                          </Box>
                          <Chip size="small" variant="outlined" label={`Qtd: ${movement.quantity}`} />
                        </Stack>
                        <Typography sx={{ mt: 2 }}>
                          Saldo: <strong>{movement.previousBalance ?? '—'} → {movement.newBalance ?? '—'}</strong>
                          {' · '}{movement.reason}
                        </Typography>
                        {movement.observation && (
                          <Typography variant="body2" color="text.secondary">{movement.observation}</Typography>
                        )}
                        <Typography variant="caption" color="text.secondary">
                          {movement.username || 'Usuário registrado'} · {new Date(movement.createdAt).toLocaleString('pt-BR')}
                        </Typography>
                        {canEdit && (
                          <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
                            <Button
                              size="small"
                              startIcon={<EditIcon />}
                              onClick={() => openEditMovement(movement)}
                              disabled={movement.type === 'SAIDA_DISTRIBUICAO'}
                              title={movement.type === 'SAIDA_DISTRIBUICAO' ? 'Vinculada à entrega — não editável' : 'Editar lançamento'}
                            >
                              Editar
                            </Button>
                          </Stack>
                        )}
                      </CardContent>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            )}
          </>
        )}
      </Container>

      <Dialog open={productDialog} onClose={() => !saving && setProductDialog(false)} fullWidth maxWidth="sm" fullScreen={isMobileDialog}>
        <Box component="form" onSubmit={saveProduct}>
          <DialogTitle>{editingProduct ? 'Editar produto' : 'Cadastrar produto'}</DialogTitle>
          <DialogContent>
            {movementError && <Alert severity="error" sx={{ mb: 2 }}>{movementError}</Alert>}
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField required fullWidth label="Nome" value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} inputProps={{ maxLength: 255 }} />
              <TextField fullWidth label="Categoria" value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} inputProps={{ maxLength: 100 }} />
              <TextField required fullWidth label="Unidade de medida" placeholder="Ex.: unidade, kg, pacote" value={productForm.unit} onChange={(event) => setProductForm({ ...productForm, unit: event.target.value })} inputProps={{ maxLength: 50 }} />
              <TextField fullWidth type="number" label="Quantidade total em estoque" value={productForm.initialQuantity ?? 0} onChange={(event) => setProductForm({ ...productForm, initialQuantity: Number(event.target.value) })} helperText="Quanto você já tem do item hoje. Vira uma entrada no estoque — 0 não movimenta." inputProps={{ min: 0, step: 1 }} />
              <TextField fullWidth type="number" label="Estoque mínimo" value={productForm.minimumQuantity} onChange={(event) => setProductForm({ ...productForm, minimumQuantity: Number(event.target.value) })} helperText="Alerta de reposição — pode deixar 0." inputProps={{ min: 0, step: 1 }} />
              <TextField
                fullWidth
                label="Código de barras (EAN)"
                value={productForm.barcode ?? ''}
                onChange={(event) => setProductForm({ ...productForm, barcode: event.target.value })}
                helperText="Clique em 'Bipar código' e passe o produto no leitor — o número entra sozinho. Salvar associa o código a este item."
                inputRef={barcodeInputRef}
                inputProps={{ maxLength: 64, onFocus: (e: FocusEvent<HTMLInputElement>) => e.target.select() }}
              />
              <Button
                variant="outlined"
                size="small"
                sx={{ alignSelf: 'flex-start' }}
                onClick={() => { barcodeInputRef.current?.focus(); barcodeInputRef.current?.select() }}
              >
                Bipar código de barras
              </Button>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2, gap: 1, flexWrap: 'wrap' }}>
            <Button onClick={() => setProductDialog(false)} disabled={saving}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={movementDialog} onClose={() => !saving && setMovementDialog(false)} fullWidth maxWidth="sm" fullScreen={isMobileDialog}>
        <Box component="form" onSubmit={saveMovement}>
          <DialogTitle>Registrar movimentação</DialogTitle>
          <DialogContent>
            {movementError && <Alert severity="error" sx={{ mb: 2 }}>{movementError}</Alert>}
            <Stack spacing={2} sx={{ mt: 1 }}>
              <FormControl fullWidth>
                <InputLabel>Tipo de movimentação</InputLabel>
                <Select
                  value={movementForm.type}
                  label="Tipo de movimentação"
                  onChange={(event) => setMovementForm({ ...movementForm, type: event.target.value as MovementType })}
                >
                  {Object.entries(movementLabels)
                    .filter(([value]) => value !== 'SAIDA_DISTRIBUICAO')
                    .map(([value, label]) => (
                    <MenuItem key={value} value={value}>{label}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              {movementForm.type === 'AJUSTE' && (
                <FormControl fullWidth>
                  <InputLabel>Direção do ajuste</InputLabel>
                  <Select value={movementForm.adjustmentDirection || ''} label="Direção do ajuste" onChange={(event) => setMovementForm({ ...movementForm, adjustmentDirection: event.target.value as 'ENTRADA' | 'SAIDA' })}>
                    <MenuItem value="ENTRADA">Aumentar saldo</MenuItem>
                    <MenuItem value="SAIDA">Reduzir saldo</MenuItem>
                  </Select>
                </FormControl>
              )}
              <TextField required fullWidth type="number" label="Quantidade" value={movementForm.quantity} onChange={(event) => setMovementForm({ ...movementForm, quantity: Number(event.target.value) })} inputProps={{ min: 1, step: 1 }} />
              <TextField required fullWidth label="Motivo" value={movementForm.reason} onChange={(event) => setMovementForm({ ...movementForm, reason: event.target.value })} inputProps={{ maxLength: 2000 }} />
              <TextField fullWidth multiline minRows={2} label="Observação" value={movementForm.observation || ''} onChange={(event) => setMovementForm({ ...movementForm, observation: event.target.value })} inputProps={{ maxLength: 2000 }} />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2, gap: 1, flexWrap: 'wrap' }}>
            <Button onClick={() => setMovementDialog(false)} disabled={saving}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Registrando...' : 'Confirmar movimentação'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={Boolean(editMovement)} onClose={() => !saving && setEditMovement(null)} fullWidth maxWidth="sm" fullScreen={isMobileDialog}>
        <Box component="form" onSubmit={saveEditMovement}>
          <DialogTitle>Editar movimentação</DialogTitle>
          <DialogContent>
            {movementError && <Alert severity="error" sx={{ mb: 2 }}>{movementError}</Alert>}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
              {editMovement?.productName} · {editMovement ? movementLabels[editMovement.type] : ''}
              {' — '}o saldo do produto e dos lançamentos seguintes será ajustado.
            </Typography>
            <Stack spacing={2}>
              <TextField required fullWidth type="number" label="Quantidade do lançamento" value={editMovementForm.quantity} onChange={(event) => setEditMovementForm({ ...editMovementForm, quantity: Number(event.target.value) })} inputProps={{ min: 1, step: 1 }} />
              <TextField fullWidth label="Motivo" value={editMovementForm.reason} onChange={(event) => setEditMovementForm({ ...editMovementForm, reason: event.target.value })} inputProps={{ maxLength: 2000 }} />
              <TextField fullWidth multiline minRows={2} label="Observação" value={editMovementForm.observation} onChange={(event) => setEditMovementForm({ ...editMovementForm, observation: event.target.value })} inputProps={{ maxLength: 2000 }} />
              <TextField
                fullWidth
                label="Código de barras do produto (EAN)"
                value={editMovementForm.barcode}
                onChange={(event) => setEditMovementForm({ ...editMovementForm, barcode: event.target.value })}
                helperText="Opcional — altere só se quiser trocar o código associado a este produto."
                inputRef={editBarcodeRef}
                inputProps={{ maxLength: 64, onFocus: (e: FocusEvent<HTMLInputElement>) => e.target.select() }}
              />
              <Button
                variant="outlined"
                size="small"
                sx={{ alignSelf: 'flex-start' }}
                onClick={() => { editBarcodeRef.current?.focus(); editBarcodeRef.current?.select() }}
              >
                Bipar código de barras
              </Button>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2, gap: 1, flexWrap: 'wrap' }}>
            <Button onClick={() => setEditMovement(null)} disabled={saving}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={confirmMovement} onClose={() => !saving && setConfirmMovement(false)} fullWidth maxWidth="xs">
        <DialogTitle>Confirmar movimentação</DialogTitle>
        <DialogContent>
          <Typography>
            Confirma {movementForm.type === 'AJUSTE' ? 'o ajuste do saldo' : 'o registro da perda'} de {movementForm.quantity} unidade(s)?
            Essa ação ficará registrada no histórico.
          </Typography>
          {movementError && <Alert severity="error" sx={{ mt: 2 }}>{movementError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmMovement(false)} disabled={saving}>Voltar</Button>
          <Button variant="contained" color="warning" onClick={() => void registerMovement()} disabled={saving}>
            {saving ? 'Registrando...' : 'Confirmar'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={showProductHistory !== null} onClose={() => setShowProductHistory(null)} fullWidth maxWidth="md" fullScreen={isMobileDialog}>
        <DialogTitle>Histórico do produto</DialogTitle>
        <DialogContent>
          {productHistory.length === 0 ? (
            <Alert severity="info">Nenhuma movimentação registrada para este produto.</Alert>
          ) : productHistory.map((movement) => (
            <Card variant="outlined" sx={{ mb: 1 }} key={movement.id}>
              <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography fontWeight={700}>{movementLabels[movement.type]} · {movement.quantity}</Typography>
                <Typography>Saldo: {movement.previousBalance ?? '—'} → {movement.newBalance ?? '—'}</Typography>
                <Typography variant="body2">{movement.reason}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {movement.username || 'Usuário registrado'} · {new Date(movement.createdAt).toLocaleString('pt-BR')}
                </Typography>
              </CardContent>
            </Card>
          ))}
        </DialogContent>
        <DialogActions><Button onClick={() => setShowProductHistory(null)}>Fechar</Button></DialogActions>
      </Dialog>

      <Dialog open={Boolean(confirmProduct)} onClose={() => !saving && setConfirmProduct(null)} fullWidth maxWidth="xs">
        <DialogTitle>{confirmProduct?.active ? 'Inativar produto?' : 'Ativar produto?'}</DialogTitle>
        <DialogContent>
          <Typography>
            {confirmProduct?.active
              ? `O produto ${confirmProduct.name} deixará de aceitar movimentações. O histórico será preservado.`
              : `Deseja ativar o produto ${confirmProduct?.name}?`}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmProduct(null)} disabled={saving}>Cancelar</Button>
          <Button variant="contained" onClick={() => void toggleProductStatus()} disabled={saving}>Confirmar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={importPreview !== null} onClose={() => !importing && setImportPreview(null)} fullWidth maxWidth="sm" fullScreen={isMobileDialog}>
        <DialogTitle>Confirmar importação da planilha</DialogTitle>
        <DialogContent>
          {importPreview && importPreview.length === 0 ? (
            <Alert severity="info">Nenhuma alteração encontrada. Preencha a coluna "Nova quantidade" na planilha exportada.</Alert>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Confira se são realmente estes itens que mudaram:
              </Typography>
              <Stack spacing={1}>
                {importPreview?.map((change) => (
                  <Box key={change.productId} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1 }}>
                    <Typography fontWeight={700}>{change.name} ({change.unit})</Typography>
                    <Typography variant="body2">
                      {change.currentQuantity} → <strong>{change.newQuantity}</strong> ({change.delta > 0 ? '+' : ''}{change.delta})
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setImportPreview(null)} disabled={importing}>Cancelar</Button>
          <Button variant="contained" onClick={() => void confirmImport()}
            disabled={importing || !importPreview || importPreview.length === 0}>
            {importing ? 'Importando...' : 'Confirmar alterações'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default StockPage
