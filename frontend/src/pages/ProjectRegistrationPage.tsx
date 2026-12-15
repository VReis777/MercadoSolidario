import { ChangeEvent, FormEvent, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Grid,
  List,
  ListItem,
  ListItemText,
  TextField,
  Typography,
} from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import { Link as RouterLink, useParams } from 'react-router-dom'
import api from '../services/api'
import { getApiErrorMessage } from '../utils/apiError'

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

/** "projeto-do-morro" → "Projeto Do Morro"; nomes já escritos são mantidos. */
function slugToProjectName(slug: string | undefined): string {
  if (!slug) return ''
  const withSpaces = slug.replace(/-/g, ' ').trim()
  const words = withSpaces.split(/\s+/)
  const allLower = words.every((w) => w === w.toLowerCase())
  if (!allLower) return withSpaces
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

function ProjectRegistrationPage() {
  const { project: projectSlug } = useParams()
  const linkedProject = slugToProjectName(projectSlug)
  const [coordinatorName, setCoordinatorName] = useState('')
  const [projectName, setProjectName] = useState(linkedProject)
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const projectReady = projectName.trim().length > 0 && coordinatorName.trim().length > 0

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

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!file) {
      setError('Selecione a planilha preenchida (.xlsx ou .xls).')
      return
    }
    setSaving(true)
    setError('')
    setResult(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('coordinatorName', coordinatorName.trim())
      formData.append('projectName', projectName.trim())
      const response = await api.post<ImportResult>('/public/beneficiaries/project-import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setResult(response.data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Não foi possível importar a planilha. Verifique o arquivo e tente novamente.'))
    } finally {
      setSaving(false)
    }
  }

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] || null)
    setResult(null)
  }

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 6 } }}>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 4 } }}>
          <Typography variant="h5" color="primary" fontWeight={700} gutterBottom>
            Cadastro de famílias via projeto
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Baixe a planilha modelo, preencha uma família por linha e envie o arquivo.
            Somente as linhas completas e válidas serão cadastradas — o sistema mostra
            quais nomes foram aceitos e o que falta nas demais.
          </Typography>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6}>
              <TextField required fullWidth label="Nome do responsável pelo projeto"
                value={coordinatorName} onChange={(e) => setCoordinatorName(e.target.value)}
                inputProps={{ maxLength: 255 }}
                helperText="Pessoa que está enviando a lista" />
            </Grid>
            <Grid item xs={12} sm={6}>
              {linkedProject ? (
                <Box>
                  <Typography variant="body2" sx={{ mb: 0.5 }}>Projeto</Typography>
                  <Chip color="primary" label={linkedProject} />
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                    Definido pelo link que você recebeu — não pode ser alterado.
                  </Typography>
                </Box>
              ) : (
                <TextField required fullWidth label="Nome do projeto"
                  value={projectName} onChange={(e) => setProjectName(e.target.value)}
                  inputProps={{ maxLength: 255 }} />
              )}
            </Grid>
          </Grid>

          <Box sx={{ mb: 3, p: 2, border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
            <Button variant="outlined" startIcon={<DownloadIcon />} onClick={downloadTemplate}
              disabled={downloading || !projectReady}>
              {downloading ? 'Baixando...' : '1. Baixar planilha modelo (Excel)'}
            </Button>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              A planilha já vem com todas as colunas e as instruções de preenchimento.
            </Typography>
          </Box>

          <Box component="form" onSubmit={submit}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Button variant="outlined" component="label" startIcon={<UploadFileIcon />}
                  sx={{ mr: 2 }}>
                  2. Escolher planilha preenchida
                  <input ref={fileInputRef} type="file" hidden accept=".xlsx,.xls"
                    onChange={onFileChange} />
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
          </Box>

          {result && (
            <Box sx={{ mt: 3 }}>
              <Alert severity={result.failed === 0 ? 'success' : 'warning'} sx={{ mb: 2 }}>
                {result.created} cadastro(s) realizado(s) de {result.totalRows} linha(s) lida(s).
                {result.failed > 0 && ` ${result.failed} linha(s) recusada(s) — veja abaixo o que falta.`}
              </Alert>
              {result.createdNames.length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" gutterBottom>
                    Nomes cadastrados ({result.createdNames.length})
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {result.createdNames.map((name, idx) => (
                      <Chip key={idx} size="small" color="success" variant="outlined" label={name} />
                    ))}
                  </Box>
                </Box>
              )}
              {result.errors.length > 0 && (
                <Box>
                  <Typography variant="subtitle2" color="error" gutterBottom>
                    Linhas recusadas — corrija na planilha e envie novamente
                  </Typography>
                  <List dense disablePadding>
                    {result.errors.map((rowError) => (
                      <ListItem key={rowError.row} disableGutters>
                        <ListItemText
                          primary={`Linha ${rowError.row}${rowError.name ? ` — ${rowError.name}` : ''}`}
                          secondary={rowError.messages.join(' ')}
                        />
                      </ListItem>
                    ))}
                  </List>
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
