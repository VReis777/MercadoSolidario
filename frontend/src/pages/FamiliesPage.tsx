import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import {
  Container,
  Box,
  Typography,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  TextField,
  IconButton,
  CircularProgress,
  Alert,
  Toolbar,
  Fab,
  Tooltip,
  Grid,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Card,
  CardContent,
  AppBar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  useMediaQuery,
} from '@mui/material'
import {
  Add as AddIcon,
  Search as SearchIcon,
  Edit as EditIcon,
  Visibility as VisibilityIcon,
  Refresh as RefreshIcon,
  ArrowBack as ArrowBackIcon,
  Upload as UploadIcon,
  History as HistoryIcon,
  FilterList as FilterListIcon,
  Download as DownloadIcon,
} from '@mui/icons-material'
import familyService from '../services/familyService'
import { Family } from '../types/family'
import FamilyForm from '../components/FamilyForm'
import FamilyDetails from '../components/FamilyDetails'
import ImportPreviousBeneficiaries from '../components/ImportPreviousBeneficiaries'
import ThemeToggle from '../components/ThemeToggle'
import { getApiErrorMessage } from '../utils/apiError'
import { maskCpf } from '../utils/cpf'

function FamiliesPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const isMobile = useMediaQuery('(max-width:767px)')
  const [families, setFamilies] = useState<Family[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterMaxIncome, setFilterMaxIncome] = useState('')
  const [filterMinIncome, setFilterMinIncome] = useState('')
  const [filterMinPeople, setFilterMinPeople] = useState('')
  const [filterDisabled, setFilterDisabled] = useState('')
  const [filterRent, setFilterRent] = useState('')
  const [filterSingleParent, setFilterSingleParent] = useState('')
  const [filterReason, setFilterReason] = useState('')
  const [filterOrigin, setFilterOrigin] = useState('')
  const [filterProject, setFilterProject] = useState('')
  const [projectNames, setProjectNames] = useState<string[]>([])

  const SINGLE_PARENT_WORDS = ['', 'nao tem', 'não tem', 'nao', 'não', 'nenhum', 'solteiro', 'solteira', 'viuvo', 'viúvo', 'viuva', 'viúva']
  const isSingleParent = (spouse?: string) =>
    !spouse || SINGLE_PARENT_WORDS.includes(spouse.trim().toLowerCase())

  const advancedFilters = [
    filterMaxIncome, filterMinIncome, filterMinPeople,
    filterDisabled, filterRent, filterSingleParent, filterReason, filterOrigin, filterProject,
  ]
  const activeFilterCount = advancedFilters.filter(Boolean).length
  const hasAdvancedFilter = activeFilterCount > 0

  const clearFilters = () => {
    setFilterMaxIncome(''); setFilterMinIncome(''); setFilterMinPeople('')
    setFilterDisabled(''); setFilterRent(''); setFilterSingleParent('')
    setFilterReason(''); setFilterOrigin(''); setFilterProject('')
  }
  const [page, setPage] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [selectedFamily, setSelectedFamily] = useState<Family | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [showPreviousBeneficiaries, setShowPreviousBeneficiaries] = useState(false)

  useEffect(() => {
    loadFamilies()
  }, [page, statusFilter, showPreviousBeneficiaries, hasAdvancedFilter])

  useEffect(() => {
    familyService.getReferralProjects()
      .then(setProjectNames)
      .catch(() => setProjectNames([]))
  }, [])

  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const id = Number(searchParams.get('id'))
    if (!id) return
    familyService.getById(id)
      .then((details) => { setSelectedFamily(details); setDetailsOpen(true) })
      .catch(() => setError('Não foi possível abrir a família.'))
      .finally(() => {
        searchParams.delete('id')
        setSearchParams(searchParams, { replace: true })
      })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const loadFamilies = async () => {
    setLoading(true)
    setError('')
    try {
      const params: Record<string, string | number> = {
        page: hasAdvancedFilter ? 0 : page,
        size: hasAdvancedFilter ? 500 : 10,
      }
      if (statusFilter) params.status = statusFilter
      if (searchTerm) params.name = searchTerm
      if (showPreviousBeneficiaries) params.previousBeneficiary = 'true'

      const response = await familyService.search(params)
      setFamilies(response.content)
      setTotalPages(response.totalPages)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Erro ao carregar famílias'))
    } finally {
      setLoading(false)
    }
  }

  const visibleFamilies = families.filter((family) => {
    const income = Number(family.totalIncome)
    if (filterMaxIncome && income > Number(filterMaxIncome.replace(',', '.'))) return false
    if (filterMinIncome && income < Number(filterMinIncome.replace(',', '.'))) return false
    if (filterMinPeople && Number(family.householdSize) < Number(filterMinPeople)) return false
    if (filterDisabled === 'sim' && !(family.disabledCount && family.disabledCount > 0)) return false
    if (filterDisabled === 'nao' && family.disabledCount && family.disabledCount > 0) return false
    if (filterRent === 'sim' && !family.paysRent) return false
    if (filterRent === 'nao' && family.paysRent) return false
    if (filterSingleParent === 'sim' && !isSingleParent(family.spouseName)) return false
    if (filterSingleParent === 'nao' && isSingleParent(family.spouseName)) return false
    if (filterReason && family.requestReason !== filterReason) return false
    if (filterOrigin && family.origin !== filterOrigin) return false
    if (filterProject && !(
      family.registrationChannel === 'PROJETO' &&
      (family.referrerName || '').toLowerCase().includes(filterProject.toLowerCase())
    )) return false
    return true
  })

  const handleExport = async () => {
    setExporting(true)
    setError('')
    try {
      const blob = await familyService.exportWorkbook()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `familias-${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Não foi possível exportar a planilha.'))
    } finally {
      setExporting(false)
    }
  }

  const handleSearch = () => {
    setPage(0)
    loadFamilies()
  }

  const handleView = async (family: Family) => {
    try {
      const details = await familyService.getById(family.id)
      setSelectedFamily(details)
      setDetailsOpen(true)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Não foi possível abrir os detalhes da família.'))
    }
  }

  const handleEdit = (family: Family) => {
    setSelectedFamily(family)
    setFormOpen(true)
  }

  const handleNewFamily = () => {
    setSelectedFamily(null)
    setFormOpen(true)
  }

  const handleFormSuccess = () => {
    loadFamilies()
  }

  const handleDetailsEdit = () => {
    setDetailsOpen(false)
    setFormOpen(true)
  }

  const canEdit = () => {
    if (!user?.roles) return false
    return user.roles.some((role: string) =>
      ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'].includes(role)
    )
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'CADASTRADA': return 'default'
      case 'EM_ANALISE': return 'warning'
      case 'APROVADA': return 'info'
      case 'CONTEMPLADA': return 'primary'
      case 'EM_ATENDIMENTO': return 'info'
      case 'ATENDIDA': return 'success'
      case 'INATIVA': return 'secondary'
      case 'CANCELADA': return 'error'
      default: return 'default'
    }
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value)
  }

  const channelLabel = (family: Family) => {
    if (family.registrationChannel === 'INSTAGRAM') return 'Instagram'
    if (family.registrationChannel === 'PROJETO') return 'Projeto'
    if (family.registrationChannel === 'SITE') return 'Site'
    return family.registrationChannel || '-'
  }

  const familyActions = (family: Family) => (
    <Box>
      <Tooltip title="Visualizar">
        <IconButton size="small" onClick={() => handleView(family)} aria-label={`Visualizar ${family.responsibleName}`}>
          <VisibilityIcon />
        </IconButton>
      </Tooltip>
      {canEdit() && (
        <Tooltip title="Editar">
          <IconButton size="small" onClick={() => handleEdit(family)} aria-label={`Editar ${family.responsibleName}`}>
            <EditIcon />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  )

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 8, overflowX: 'hidden' }}>
      <AppBar position="static" elevation={0} color="primary">
        <Toolbar>
          <IconButton color="inherit" onClick={() => navigate('/modulos')} aria-label="Voltar ao dashboard">
            <ArrowBackIcon />
          </IconButton>
          <Typography variant="h6" sx={{ flexGrow: 1 }}>Famílias</Typography>
          <ThemeToggle />
          {canEdit() && (
            <Button color="inherit" startIcon={<DownloadIcon />} onClick={handleExport} disabled={exporting} sx={{ mr: 1 }}>
              {exporting ? 'Exportando…' : 'Excel'}
            </Button>
          )}
          {canEdit() && (
            <Button color="inherit" startIcon={<UploadIcon />} onClick={() => setImportOpen(true)} sx={{ mr: 1 }}>
              Importar
            </Button>
          )}
          <Button color="inherit" startIcon={<RefreshIcon />} onClick={loadFamilies} disabled={loading}>
            Atualizar
          </Button>
        </Toolbar>
      </AppBar>

      <Container maxWidth="xl" sx={{ mt: 3 }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}

        <Paper sx={{ p: 3, mb: 3 }}>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                fullWidth
                label="Buscar por nome"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                InputProps={{
                  endAdornment: (
                    <IconButton onClick={handleSearch} size="small" aria-label="Buscar">
                      <SearchIcon />
                    </IconButton>
                  ),
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={statusFilter}
                  label="Status"
                  onChange={(e) => {
                    setStatusFilter(e.target.value)
                    setPage(0)
                  }}
                >
                  <MenuItem value="">Todos</MenuItem>
                  <MenuItem value="CADASTRADA">Cadastrada</MenuItem>
                  <MenuItem value="EM_ANALISE">Em Análise</MenuItem>
                  <MenuItem value="APROVADA">Aprovada</MenuItem>
                  <MenuItem value="CONTEMPLADA">Contemplada</MenuItem>
                  <MenuItem value="EM_ATENDIMENTO">Em Atendimento</MenuItem>
                  <MenuItem value="ATENDIDA">Beneficiada</MenuItem>
                  <MenuItem value="INATIVA">Inativa</MenuItem>
                  <MenuItem value="CANCELADA">Cancelada</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <Button
                fullWidth
                variant={hasAdvancedFilter ? 'contained' : 'outlined'}
                startIcon={<FilterListIcon />}
                onClick={() => setFiltersOpen(true)}
                sx={{ height: 56 }}
              >
                Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </Button>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Button
                fullWidth
                variant={showPreviousBeneficiaries ? "contained" : "outlined"}
                color={showPreviousBeneficiaries ? "secondary" : "primary"}
                startIcon={<HistoryIcon />}
                onClick={() => {
                  setShowPreviousBeneficiaries(!showPreviousBeneficiaries)
                  setPage(0)
                }}
                sx={{ height: 56 }}
              >
                {showPreviousBeneficiaries ? 'Todas as famílias' : 'Beneficiários anteriores'}
              </Button>
            </Grid>
          </Grid>
        </Paper>

        {loading ? (
          <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress /></Box>
        ) : families.length === 0 ? (
          <Alert severity="info">Nenhuma família encontrada</Alert>
        ) : isMobile ? (
          <Grid container spacing={2}>
            {visibleFamilies.map((family) => (
              <Grid item xs={12} key={family.id}>
                <Card>
                  <CardContent>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 1 }}>
                      <Typography fontWeight={700}>
                        {family.responsibleName}
                        {(family.disabledCount || 0) > 0 && (
                          <Tooltip title={`${family.disabledCount} pessoa(s) com deficiência na família`}>
                            <Chip label="#" size="small" color="info" sx={{ ml: 1 }} />
                          </Tooltip>
                        )}
                        {family.waivesBenefit && (
                          <Tooltip title={family.waivesBenefitNote || 'Abriu mão do benefício'}>
                            <Chip label="Abriu mão" size="small" color="warning" variant="outlined" sx={{ ml: 1 }} />
                          </Tooltip>
                        )}
                        {Number(family.priorityAdjustment || 0) > 0 && (
                          <Tooltip title={family.priorityAdjustmentNote || 'Prioridade marcada'}>
                            <Chip label="Prioridade" size="small" color="warning" sx={{ ml: 1 }} />
                          </Tooltip>
                        )}
                      </Typography>
                      <Chip label={family.status.replace('_', ' ')} color={getStatusColor(family.status)} size="small" />
                    </Box>
                    <Typography variant="body2">CPF: {maskCpf(family.cpf)}</Typography>
                    <Typography variant="body2">{family.phone || 'Sem telefone'}</Typography>
                    <Typography variant="body2">{family.householdSize} pessoas · {formatCurrency(family.totalIncome)}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {channelLabel(family)}{family.referrerName ? ` · ${family.referrerName}` : ''}
                    </Typography>
                    {familyActions(family)}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        ) : (
          <Paper>
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table sx={{ minWidth: 1100 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Responsável</TableCell>
                    <TableCell>CPF</TableCell>
                    <TableCell>Telefone</TableCell>
                    <TableCell>Pessoas</TableCell>
                    <TableCell>Renda</TableCell>
                    <TableCell>Canal</TableCell>
                    <TableCell>Indicação / Projeto</TableCell>
                    <TableCell>Motivo</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Ações</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visibleFamilies.map((family) => (
                    <TableRow key={family.id}>
                      <TableCell>
                        {family.responsibleName}
                        {(family.disabledCount || 0) > 0 && (
                          <Tooltip title={`${family.disabledCount} pessoa(s) com deficiência na família`}>
                            <Chip label="#" size="small" color="info" sx={{ ml: 1 }} />
                          </Tooltip>
                        )}
                        {family.waivesBenefit && (
                          <Tooltip title={family.waivesBenefitNote || 'Abriu mão do benefício'}>
                            <Chip label="Abriu mão" size="small" color="warning" variant="outlined" sx={{ ml: 1 }} />
                          </Tooltip>
                        )}
                        {Number(family.priorityAdjustment || 0) > 0 && (
                          <Tooltip title={family.priorityAdjustmentNote || 'Prioridade marcada'}>
                            <Chip label="Prioridade" size="small" color="warning" sx={{ ml: 1 }} />
                          </Tooltip>
                        )}
                      </TableCell>
                      <TableCell>{maskCpf(family.cpf)}</TableCell>
                      <TableCell>{family.phone || '-'}</TableCell>
                      <TableCell>{family.householdSize}</TableCell>
                      <TableCell>{formatCurrency(family.totalIncome)}</TableCell>
                      <TableCell>{channelLabel(family)}</TableCell>
                      <TableCell>{family.referrerName || '-'}</TableCell>
                      <TableCell>{family.requestReason?.replace(/_/g, ' ') || '-'}</TableCell>
                      <TableCell>
                        <Chip
                          label={family.status.replace('_', ' ')}
                          color={getStatusColor(family.status)}
                          size="small"
                        />
                      </TableCell>
                      <TableCell align="right">{familyActions(family)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        )}

        {hasAdvancedFilter ? (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mt: 3 }}>
            {visibleFamilies.length} família(s) encontrada(s) com os filtros aplicados
          </Typography>
        ) : (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', mt: 3, gap: 1, flexWrap: 'wrap' }}>
            <Button disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
            <Typography>Página {page + 1} de {Math.max(totalPages, 1)}</Typography>
            <Button disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>Próxima</Button>
          </Box>
        )}

        {canEdit() && (
          <Fab
            color="primary"
            aria-label="Nova família"
            sx={{ position: 'fixed', bottom: 16, right: 16 }}
            onClick={handleNewFamily}
          >
            <AddIcon />
          </Fab>
        )}

        <FamilyForm
          open={formOpen}
          onClose={() => setFormOpen(false)}
          onSuccess={handleFormSuccess}
          family={selectedFamily}
        />

        <FamilyDetails
          open={detailsOpen}
          onClose={() => setDetailsOpen(false)}
          family={selectedFamily}
          onEdit={handleDetailsEdit}
          onUpdated={loadFamilies}
          userRoles={user?.roles || []}
        />

        <ImportPreviousBeneficiaries
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImportComplete={loadFamilies}
        />

        <Dialog open={filtersOpen} onClose={() => setFiltersOpen(false)} maxWidth="sm" fullWidth>
          <DialogTitle>Filtros das famílias</DialogTitle>
          <DialogContent>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Combine os critérios que precisar — só aparecem as famílias que atendem a todos.
            </Typography>
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              <Grid item xs={6}>
                <TextField fullWidth type="number" size="small" label="Renda de (R$)"
                  value={filterMinIncome} onChange={(e) => setFilterMinIncome(e.target.value)}
                  inputProps={{ min: 0, step: 100 }} />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="number" size="small" label="Renda até (R$)"
                  value={filterMaxIncome} onChange={(e) => setFilterMaxIncome(e.target.value)}
                  inputProps={{ min: 0, step: 100 }} />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="number" size="small" label="Pessoas na família (mín.)"
                  value={filterMinPeople} onChange={(e) => setFilterMinPeople(e.target.value)}
                  inputProps={{ min: 1, step: 1 }} />
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Com deficiência</InputLabel>
                  <Select value={filterDisabled} label="Com deficiência"
                    onChange={(e) => setFilterDisabled(e.target.value)}>
                    <MenuItem value="">Todos</MenuItem>
                    <MenuItem value="sim">Sim</MenuItem>
                    <MenuItem value="nao">Não</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Paga aluguel</InputLabel>
                  <Select value={filterRent} label="Paga aluguel"
                    onChange={(e) => setFilterRent(e.target.value)}>
                    <MenuItem value="">Todos</MenuItem>
                    <MenuItem value="sim">Sim</MenuItem>
                    <MenuItem value="nao">Não</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Pai/mãe solo</InputLabel>
                  <Select value={filterSingleParent} label="Pai/mãe solo"
                    onChange={(e) => setFilterSingleParent(e.target.value)}>
                    <MenuItem value="">Todos</MenuItem>
                    <MenuItem value="sim">Sim</MenuItem>
                    <MenuItem value="nao">Não</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Maior necessidade</InputLabel>
                  <Select value={filterReason} label="Maior necessidade"
                    onChange={(e) => setFilterReason(e.target.value)}>
                    <MenuItem value="">Todos</MenuItem>
                    <MenuItem value="DESEMPREGO">Desemprego</MenuItem>
                    <MenuItem value="BAIXA_RENDA">Baixa renda</MenuItem>
                    <MenuItem value="EMERGENCIA_FINANCEIRA">Emergência financeira</MenuItem>
                    <MenuItem value="DOENCA_FAMILIA">Doença na família</MenuItem>
                    <MenuItem value="PERDA_RENDA">Perda de renda</MenuItem>
                    <MenuItem value="SITUACAO_HABITACIONAL">Situação habitacional</MenuItem>
                    <MenuItem value="FAMILIA_NUMEROSA">Família numerosa</MenuItem>
                    <MenuItem value="OUTRO">Outro</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Origem do cadastro</InputLabel>
                  <Select value={filterOrigin} label="Origem do cadastro"
                    onChange={(e) => setFilterOrigin(e.target.value)}>
                    <MenuItem value="">Todos</MenuItem>
                    <MenuItem value="CADASTRO_PROPRIO">Cadastro próprio</MenuItem>
                    <MenuItem value="INDICACAO">Indicação</MenuItem>
                    <MenuItem value="IGREJA">Igreja</MenuItem>
                    <MenuItem value="DIACONO">Voluntário ADM</MenuItem>
                    <MenuItem value="PASTOR">Pastor</MenuItem>
                    <MenuItem value="MEMBRO_IGREJA">Membro da igreja</MenuItem>
                    <MenuItem value="INSTITUICAO_PARCEIRA">Instituição parceira</MenuItem>
                    <MenuItem value="OUTRO">Outro</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Projeto</InputLabel>
                  <Select value={filterProject} label="Projeto"
                    onChange={(e) => setFilterProject(e.target.value)}>
                    <MenuItem value="">Todos</MenuItem>
                    {projectNames.map((name) => (
                      <MenuItem key={name} value={name}>{name}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={clearFilters}>Limpar tudo</Button>
            <Button variant="contained" onClick={() => setFiltersOpen(false)}>
              Ver {visibleFamilies.length} família(s)
            </Button>
          </DialogActions>
        </Dialog>
      </Container>
    </Box>
  )
}

export default FamiliesPage
