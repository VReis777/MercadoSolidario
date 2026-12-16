import { ChangeEvent, FormEvent, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Container,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import DownloadIcon from '@mui/icons-material/Download'
import PersonAddIcon from '@mui/icons-material/PersonAdd'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import { Link as RouterLink } from 'react-router-dom'
import api from '../services/api'
import { getApiErrorMessage } from '../utils/apiError'

const needOptions = [
  { value: 'DESEMPREGO', label: 'Desemprego' },
  { value: 'BAIXA_RENDA', label: 'Baixa renda' },
  { value: 'EMERGENCIA_FINANCEIRA', label: 'Emergência financeira' },
  { value: 'DOENCA_FAMILIA', label: 'Doença na família' },
  { value: 'PERDA_RENDA', label: 'Perda de renda' },
  { value: 'SITUACAO_HABITACIONAL', label: 'Situação habitacional' },
  { value: 'FAMILIA_NUMEROSA', label: 'Família numerosa' },
  { value: 'OUTRO', label: 'Outro' },
]

const normalizeCpf = (value: string) => value.replace(/\D/g, '').slice(0, 11)

interface RowError {
  row: number
  name: string
  messages: string[]
}

interface ImportResult {
  fileName: string
  totalRows: number
  created: number
  failed: number
  createdNames: string[]
  errors: RowError[]
}

interface ManualEntry {
  responsibleName: string
  cpf: string
  phone: string
  email: string
  address: string
  spouseName: string
  householdSize: string
  totalIncome: string
  paysRent: boolean
  rentValue: string
  hasDisabled: boolean
  disabledCount: string
  requestReason: string
  hasChildren: boolean
  childrenAges: string
  hasElderly: boolean
  elderlyAges: string
  receivesBenefit: boolean | null
  benefitDetails: string
  observations: string
  documentsConsent: boolean
  indicador: string
  projeto: string
}

const emptyEntry = (): ManualEntry => ({
  responsibleName: '', cpf: '', phone: '', email: '', address: '', spouseName: '',
  householdSize: '', totalIncome: '', paysRent: false, rentValue: '',
  hasDisabled: false, disabledCount: '', requestReason: '',
  hasChildren: false, childrenAges: '', hasElderly: false, elderlyAges: '',
  receivesBenefit: null, benefitDetails: '', observations: '', documentsConsent: false,
  indicador: '', projeto: '',
})

// Aceita "1.621,00", "1621,00", "1621.00" e "1621"
const parseMoneyBR = (value: string): number => {
  const v = value.trim()
  const normalized = v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v
  return Number(normalized)
}

function entryPayload(entry: ManualEntry) {
  return {
    responsibleName: entry.responsibleName.trim(),
    cpf: normalizeCpf(entry.cpf),
    phone: entry.phone.trim(),
    email: entry.email.trim() || undefined,
    address: entry.address.trim(),
    spouseName: entry.spouseName.trim() || undefined,
    householdSize: Number(entry.householdSize),
    totalIncome: parseMoneyBR(entry.totalIncome),
    paysRent: entry.paysRent,
    rentValue: entry.paysRent && entry.rentValue.trim() ? parseMoneyBR(entry.rentValue) : undefined,
    disabledCount: entry.hasDisabled ? Number(entry.disabledCount || 0) : 0,
    requestReason: entry.requestReason,
    origin: 'INDICACAO',
    referrerName: entry.projeto.trim(),
    referralCoordinator: entry.indicador.trim(),
    observations: entry.observations.trim() || undefined,
    hasChildren: entry.hasChildren,
    childrenAges: entry.hasChildren ? entry.childrenAges.trim() : undefined,
    hasElderly: entry.hasElderly,
    elderlyAges: entry.hasElderly ? entry.elderlyAges.trim() : undefined,
    receivesBenefit: entry.receivesBenefit === true,
    benefitDetails: entry.receivesBenefit === true ? entry.benefitDetails.trim() : undefined,
    documentsConsent: entry.documentsConsent,
    registrationChannel: 'PROJETO',
  }
}

function validateEntry(entry: ManualEntry): string[] {
  const missing: string[] = []
  if (entry.responsibleName.trim().length < 3) missing.push('nome completo')
  if (normalizeCpf(entry.cpf).length !== 11) missing.push('CPF válido')
  if (!entry.phone.trim()) missing.push('telefone')
  if (!entry.address.trim()) missing.push('endereço')
  if (!entry.householdSize || Number(entry.householdSize) < 1) missing.push('pessoas na família')
  if (entry.totalIncome.trim() === '' || Number.isNaN(parseMoneyBR(entry.totalIncome))) missing.push('renda familiar')
  if (!entry.requestReason) missing.push('maior necessidade')
  if (entry.hasChildren && !entry.childrenAges.trim()) missing.push('idade das crianças')
  if (entry.hasElderly && !entry.elderlyAges.trim()) missing.push('idade dos idosos')
  if (entry.hasDisabled && !entry.disabledCount) missing.push('quantidade de PcD/neurodivergência')
  if (entry.receivesBenefit === null) missing.push('responder se recebe benefício (Sim ou Não)')
  if (entry.receivesBenefit === true && !entry.benefitDetails.trim()) missing.push('qual benefício')
  if (!entry.documentsConsent) missing.push('marcar "Estou ciente"')
  if (!entry.indicador.trim()) missing.push('nome de quem indicou')
  if (!entry.projeto.trim()) missing.push('nome do projeto')
  return missing
}

function ManualEntryForm({ entry, onChange }: { entry: ManualEntry; onChange: (e: ManualEntry) => void }) {
  const set = <K extends keyof ManualEntry>(field: K, value: ManualEntry[K]) => onChange({ ...entry, [field]: value })
  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={8}>
        <TextField required fullWidth label="Nome completo" value={entry.responsibleName}
          onChange={(e) => set('responsibleName', e.target.value)} inputProps={{ maxLength: 255 }} />
      </Grid>
      <Grid item xs={12} sm={4}>
        <TextField required fullWidth label="CPF" value={entry.cpf}
          onChange={(e) => set('cpf', normalizeCpf(e.target.value))}
          helperText="Somente números" inputProps={{ inputMode: 'numeric', maxLength: 11 }} />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField required fullWidth label="Telefone" value={entry.phone}
          onChange={(e) => set('phone', e.target.value)} inputProps={{ maxLength: 20 }}
          placeholder="(24) 99999-0000" />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField fullWidth label="E-mail (opcional)" type="email" value={entry.email}
          onChange={(e) => set('email', e.target.value)} inputProps={{ maxLength: 255 }}
          placeholder="nome@exemplo.com" />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField fullWidth label="Cônjuge (se houver)" value={entry.spouseName}
          onChange={(e) => set('spouseName', e.target.value)} inputProps={{ maxLength: 255 }} />
      </Grid>
      <Grid item xs={12}>
        <TextField required fullWidth label="Endereço" value={entry.address}
          onChange={(e) => set('address', e.target.value)} inputProps={{ maxLength: 500 }}
          placeholder="Rua, número, bairro" />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField required fullWidth label="Nome de quem indicou" value={entry.indicador}
          onChange={(e) => set('indicador', e.target.value)} inputProps={{ maxLength: 255 }}
          helperText="Pessoa ou projeto que indicou esta família" />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField required fullWidth label="Nome do projeto" value={entry.projeto}
          onChange={(e) => set('projeto', e.target.value)} inputProps={{ maxLength: 255 }}
          helperText="Se não for de nenhum projeto, escreva 'não tem projeto'" />
      </Grid>
      <Grid item xs={12} sm={4}>
        <TextField required fullWidth type="number" label="Pessoas na família" value={entry.householdSize}
          onChange={(e) => set('householdSize', e.target.value)}
          helperText="Total de pessoas que moram com você" inputProps={{ min: 1, step: 1 }} />
      </Grid>
      <Grid item xs={12} sm={4}>
        <TextField required fullWidth type="text" inputMode="decimal" label="Renda familiar (R$)" value={entry.totalIncome}
          onChange={(e) => set('totalIncome', e.target.value)}
          helperText="Use vírgula para centavos, ex.: 1.500,00. Se não tiver renda, informe 0" />
      </Grid>
      <Grid item xs={12} sm={4}>
        <FormControlLabel
          control={<Switch checked={entry.paysRent} onChange={(e) => set('paysRent', e.target.checked)} />}
          label="Paga aluguel?" sx={{ mt: 1 }} />
        {entry.paysRent && (
          <TextField fullWidth type="text" inputMode="decimal" label="Valor do aluguel (R$, opcional)" value={entry.rentValue}
            onChange={(e) => set('rentValue', e.target.value)}
            helperText="Use vírgula para centavos. Se não souber informar, deixe em branco" sx={{ mt: 1 }} />
        )}
      </Grid>
      <Grid item xs={12} sm={4}>
        <FormControlLabel
          control={<Switch checked={entry.hasDisabled} onChange={(e) => set('hasDisabled', e.target.checked)} />}
          label="Pessoa com Deficiência/Neurodivergência na família?" sx={{ mt: 1 }} />
        {entry.hasDisabled && (
          <TextField required fullWidth type="number" label="Quantas? (inclui neurodivergência)" value={entry.disabledCount}
            onChange={(e) => set('disabledCount', e.target.value)}
            inputProps={{ min: 1, step: 1 }} sx={{ mt: 1 }} />
        )}
      </Grid>
      <Grid item xs={12} sm={4}>
        <FormControl fullWidth required>
          <InputLabel>Maior necessidade</InputLabel>
          <Select value={entry.requestReason} label="Maior necessidade"
            onChange={(e) => set('requestReason', e.target.value)}>
            {needOptions.map((option) => (
              <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
      <Grid item xs={12} sm={4}>
        <FormControlLabel
          control={<Switch checked={entry.hasChildren} onChange={(e) => set('hasChildren', e.target.checked)} />}
          label="Tem criança na família?" sx={{ mt: 1 }} />
        {entry.hasChildren && (
          <TextField required fullWidth label="Idade das crianças" value={entry.childrenAges}
            onChange={(e) => set('childrenAges', e.target.value)} inputProps={{ maxLength: 255 }}
            placeholder="Ex.: 4, 7, 12" helperText="Idades separadas por vírgula" sx={{ mt: 1 }} />
        )}
      </Grid>
      <Grid item xs={12} sm={4}>
        <FormControlLabel
          control={<Switch checked={entry.hasElderly} onChange={(e) => set('hasElderly', e.target.checked)} />}
          label="Tem idoso na família?" sx={{ mt: 1 }} />
        {entry.hasElderly && (
          <TextField required fullWidth label="Idade dos idosos" value={entry.elderlyAges}
            onChange={(e) => set('elderlyAges', e.target.value)} inputProps={{ maxLength: 255 }}
            placeholder="Ex.: 68, 72" helperText="Idades separadas por vírgula" sx={{ mt: 1 }} />
        )}
      </Grid>
      <Grid item xs={12} sm={4}>
        <Typography variant="body2" sx={{ mt: 1, mb: 0.5 }}>
          Recebe algum benefício? <span style={{ color: '#d32f2f' }}>*</span>
        </Typography>
        <RadioGroup row value={entry.receivesBenefit === null ? '' : String(entry.receivesBenefit)}
          onChange={(e) => set('receivesBenefit', e.target.value === 'true')}>
          <FormControlLabel value="true" control={<Radio size="small" />} label="Sim" />
          <FormControlLabel value="false" control={<Radio size="small" />} label="Não" />
        </RadioGroup>
        {entry.receivesBenefit === true && (
          <TextField required fullWidth label="Qual benefício?" value={entry.benefitDetails}
            onChange={(e) => set('benefitDetails', e.target.value)} inputProps={{ maxLength: 255 }}
            placeholder="Ex.: Bolsa Família, BPC" sx={{ mt: 1 }} />
        )}
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField fullWidth multiline minRows={2} label="Observação" value={entry.observations}
          onChange={(e) => set('observations', e.target.value)} inputProps={{ maxLength: 2000 }} />
      </Grid>
      <Grid item xs={12} sm={6}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Poderão ser solicitados documentos para verificação dos dados informados.
        </Typography>
        <FormControlLabel
          control={<Checkbox checked={entry.documentsConsent}
            onChange={(e) => set('documentsConsent', e.target.checked)} />}
          label="Estou ciente e autorizo a verificação dos meus dados" />
      </Grid>
    </Grid>
  )
}

function ProjectRegistrationPage() {
  const [tab, setTab] = useState(0)
  const [coordinatorName, setCoordinatorName] = useState('')
  const [projectName, setProjectName] = useState('')

  const [file, setFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [draft, setDraft] = useState<ManualEntry>(emptyEntry)
  const [entries, setEntries] = useState<ManualEntry[]>([])

  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [sheetResult, setSheetResult] = useState<ImportResult | null>(null)
  const [manualResult, setManualResult] = useState<{ created: string[]; errors: { name: string; message: string }[] } | null>(null)

  const projectReady = coordinatorName.trim().length > 0 && projectName.trim().length > 0

  const downloadTemplate = async () => {
    setDownloading(true)
    setError('')
    try {
      const response = await api.get('/public/beneficiaries/project-template', { responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = 'modelo-cadastro-projeto.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Não foi possível baixar a planilha modelo.'))
    } finally {
      setDownloading(false)
    }
  }

  const submitSheet = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!file) {
      setError('Selecione a planilha preenchida (.xlsx ou .xls).')
      return
    }
    setSaving(true)
    setError('')
    setSheetResult(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('coordinatorName', coordinatorName.trim())
      formData.append('projectName', projectName.trim())
      const response = await api.post<ImportResult>('/public/beneficiaries/project-import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setSheetResult(response.data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Não foi possível importar a planilha. Verifique o arquivo e tente novamente.'))
    } finally {
      setSaving(false)
    }
  }

  const addEntry = () => {
    const missing = validateEntry(draft)
    if (missing.length > 0) {
      setError(`Complete antes de adicionar: ${missing.join(', ')}.`)
      return
    }
    setError('')
    setEntries([...entries, draft])
    setDraft(emptyEntry())
  }

  const submitManual = async () => {
    if (entries.length === 0) {
      setError('Adicione pelo menos uma pessoa antes de enviar.')
      return
    }
    setSaving(true)
    setError('')
    setManualResult(null)
    const created: string[] = []
    const errors: { name: string; message: string }[] = []
    for (const entry of entries) {
      try {
        await api.post('/public/beneficiaries', entryPayload(entry))
        created.push(entry.responsibleName.trim())
      } catch (requestError) {
        errors.push({
          name: entry.responsibleName.trim() || '(sem nome)',
          message: getApiErrorMessage(requestError, 'Não foi possível cadastrar.'),
        })
      }
    }
    setManualResult({ created, errors })
    setEntries([])
    setDraft(emptyEntry())
    setSaving(false)
  }

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] || null)
    setSheetResult(null)
  }

  const renderErrors = (errors: { row?: number; name: string; messages?: string[]; message?: string }[]) => (
    <List dense disablePadding>
      {errors.map((rowError, idx) => (
        <ListItem key={idx} disableGutters>
          <ListItemText
            primary={rowError.row ? `Linha ${rowError.row} — ${rowError.name}` : rowError.name}
            secondary={rowError.messages ? rowError.messages.join(' ') : rowError.message}
          />
        </ListItem>
      ))}
    </List>
  )

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 6 } }}>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 4 } }}>
          <Typography variant="h5" color="primary" fontWeight={700} gutterBottom>
            Cadastro de famílias via projeto
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Cadastre as famílias uma a uma ou envie uma planilha Excel com várias de uma vez.
            Em cada cadastro é preciso informar quem indicou e o nome do projeto.
          </Typography>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          <Tabs value={tab} onChange={(_, v) => { setTab(v); setError('') }} sx={{ mb: 2 }}>
            <Tab label="Cadastro manual" />
            <Tab label="Planilha Excel (várias pessoas)" />
          </Tabs>

          {tab === 0 && (
            <Box>
              <Alert severity="info" sx={{ mb: 2 }}>
                Preencha os dados de cada família e clique em "Adicionar à lista". Quando terminar,
                envie tudo de uma vez.
              </Alert>

              <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 2, mb: 2 }}>
                <Typography variant="subtitle2" gutterBottom>
                  {entries.length === 0 ? 'Nova família' : `Adicionando próxima família (${entries.length} na lista)`}
                </Typography>
                <ManualEntryForm entry={draft} onChange={setDraft} />
                <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
                  <Button variant="outlined" startIcon={<PersonAddIcon />} onClick={addEntry}>
                    Adicionar à lista
                  </Button>
                  {entries.length > 0 && (
                    <Button variant="text" color="error" onClick={() => setEntries([])}>
                      Limpar lista
                    </Button>
                  )}
                </Box>
              </Box>

              {entries.length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" gutterBottom>
                    Famílias na lista ({entries.length})
                  </Typography>
                  <List dense disablePadding>
                    {entries.map((entry, idx) => (
                      <ListItem key={idx} disableGutters
                        secondaryAction={
                          <Button size="small" color="error" onClick={() => setEntries(entries.filter((_, i) => i !== idx))}>
                            <DeleteIcon fontSize="small" />
                          </Button>
                        }>
                        <ListItemText primary={entry.responsibleName} secondary={`CPF ${entry.cpf}`} />
                      </ListItem>
                    ))}
                  </List>
                </Box>
              )}

              <Button variant="contained" size="large" fullWidth onClick={submitManual}
                disabled={saving || entries.length === 0}>
                {saving ? 'Cadastrando...' : `Cadastrar ${entries.length > 0 ? `${entries.length} ` : ''}família(s)`}
              </Button>

              {manualResult && (
                <Box sx={{ mt: 3 }}>
                  <Alert severity={manualResult.errors.length === 0 ? 'success' : 'warning'} sx={{ mb: 2 }}>
                    {manualResult.created.length} cadastro(s) realizado(s).
                    {manualResult.errors.length > 0 && ` ${manualResult.errors.length} com erro — veja abaixo.`}
                  </Alert>
                  {manualResult.created.length > 0 && (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 2 }}>
                      {manualResult.created.map((name, idx) => (
                        <Chip key={idx} size="small" color="success" variant="outlined" label={name} />
                      ))}
                    </Box>
                  )}
                  {manualResult.errors.length > 0 && renderErrors(manualResult.errors)}
                </Box>
              )}
            </Box>
          )}

          {tab === 1 && (
            <Box component="form" onSubmit={submitSheet}>
              <Alert severity="info" sx={{ mb: 2 }}>
                Use quando houver várias famílias. Baixe o modelo, preencha uma família por
                linha e envie o arquivo — quem envia a planilha vale para todas as linhas.
              </Alert>
              <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} sm={6}>
                  <TextField required fullWidth label="Nome de quem está enviando a lista"
                    value={coordinatorName} onChange={(e) => setCoordinatorName(e.target.value)}
                    inputProps={{ maxLength: 255 }}
                    helperText="Pessoa que está enviando a planilha" />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField required fullWidth label="Nome do projeto"
                    value={projectName} onChange={(e) => setProjectName(e.target.value)}
                    inputProps={{ maxLength: 255 }}
                    helperText="Se não for de nenhum projeto, escreva 'não tem projeto'" />
                </Grid>
              </Grid>
              <Box sx={{ mb: 3, p: 2, border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
                <Button variant="outlined" startIcon={<DownloadIcon />} onClick={downloadTemplate}
                  disabled={downloading}>
                  {downloading ? 'Baixando...' : '1. Baixar planilha modelo (Excel)'}
                </Button>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  A planilha já vem com todas as colunas e as instruções de preenchimento.
                </Typography>
              </Box>
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <Button variant="outlined" component="label" startIcon={<UploadFileIcon />} sx={{ mr: 2 }}>
                    2. Escolher planilha preenchida
                    <input ref={fileInputRef} type="file" hidden accept=".xlsx,.xls" onChange={onFileChange} />
                  </Button>
                  <Typography component="span" variant="body2" color="text.secondary">
                    {file ? file.name : 'Nenhum arquivo selecionado (.xlsx ou .xls)'}
                  </Typography>
                </Grid>
                <Grid item xs={12}>
                  <Button type="submit" variant="contained" size="large" fullWidth
                    disabled={saving || !projectReady || !file}>
                    {saving ? 'Enviando...' : '3. Enviar planilha e cadastrar famílias'}
                  </Button>
                </Grid>
              </Grid>

              {sheetResult && (
                <Box sx={{ mt: 3 }}>
                  <Alert severity={sheetResult.failed === 0 ? 'success' : 'warning'} sx={{ mb: 2 }}>
                    {sheetResult.created} cadastro(s) realizado(s) de {sheetResult.totalRows} linha(s) lida(s).
                    {sheetResult.failed > 0 && ` ${sheetResult.failed} linha(s) recusada(s) — veja abaixo o que falta.`}
                  </Alert>
                  {sheetResult.createdNames.length > 0 && (
                    <Box sx={{ mb: 2 }}>
                      <Typography variant="subtitle2" gutterBottom>
                        Nomes cadastrados ({sheetResult.createdNames.length})
                      </Typography>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                        {sheetResult.createdNames.map((name, idx) => (
                          <Chip key={idx} size="small" color="success" variant="outlined" label={name} />
                        ))}
                      </Box>
                    </Box>
                  )}
                  {sheetResult.errors.length > 0 && (
                    <Box>
                      <Typography variant="subtitle2" color="error" gutterBottom>
                        Linhas recusadas — corrija na planilha e envie novamente
                      </Typography>
                      {renderErrors(sheetResult.errors)}
                    </Box>
                  )}
                </Box>
              )}
            </Box>
          )}

          <Typography variant="body2" sx={{ mt: 3 }}>
            <RouterLink to="/">← Voltar à página inicial</RouterLink>
          </Typography>
        </CardContent>
      </Card>
    </Container>
  )
}

export default ProjectRegistrationPage
