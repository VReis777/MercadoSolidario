import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { Block as BlockIcon, DeleteOutline as DeleteIcon, Search as SearchIcon } from '@mui/icons-material'
import PageShell from '../components/PageShell'
import blockedPhoneService, { BlockedSearchResult } from '../services/blockedPhoneService'
import { maskCpf } from '../utils/cpf'

function BlockedPage() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<BlockedSearchResult[]>([])
  const [blocked, setBlocked] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingBlock, setPendingBlock] = useState<BlockedSearchResult | null>(null)

  const refreshBlocked = useCallback(async () => {
    try {
      setBlocked(await blockedPhoneService.list())
    } catch {
      // lista de bloqueados é complementar — não bloqueia a página
    }
  }, [])

  useEffect(() => {
    refreshBlocked()
  }, [refreshBlocked])

  const search = async () => {
    const q = query.trim()
    if (q.length < 2) return
    setLoading(true)
    setError(null)
    try {
      setResults(await blockedPhoneService.search(q))
      setSearched(true)
    } catch {
      setError('Não foi possível buscar. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  const confirmBlock = async () => {
    if (!pendingBlock?.phone) return
    const phone = pendingBlock.phone
    setPendingBlock(null)
    try {
      await blockedPhoneService.block(phone)
      await refreshBlocked()
      const digits = (p: string | null) => (p || '').replace(/\D/g, '')
      const target = digits(phone)
      setResults((prev) =>
        prev.map((r) => (digits(r.phone).endsWith(target.slice(-8)) ? { ...r, blocked: true } : r)),
      )
    } catch {
      setError('Não foi possível bloquear este telefone.')
    }
  }

  const unblock = async (phone: string) => {
    try {
      await blockedPhoneService.unblock(phone)
      await refreshBlocked()
    } catch {
      setError('Não foi possível desbloquear este telefone.')
    }
  }

  return (
    <PageShell title="Bloqueio de Cadastros">
      <Alert severity="info" sx={{ mb: 2 }}>
        Telefones bloqueados não conseguem se cadastrar (famílias, projeto e corrida),
        não passam da triagem (Aprovada/Contemplada) e têm cadastros ignorados em
        importações de planilha. A regra vale para todos os anos.
      </Alert>

      <Paper sx={{ p: 2, mb: 3 }}>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          <TextField
            label="Buscar por nome ou telefone"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && search()}
            size="small"
            fullWidth
          />
          <Button
            variant="contained"
            startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <SearchIcon />}
            onClick={search}
            disabled={loading || query.trim().length < 2}
          >
            Buscar
          </Button>
        </Box>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {searched && (
        <TableContainer component={Paper} sx={{ mb: 3 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Nome</TableCell>
                <TableCell>Telefone</TableCell>
                <TableCell>Origem</TableCell>
                <TableCell align="right">Ação</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {results.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} align="center">
                    <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                      Nenhum cadastro encontrado para essa busca.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {results.map((r, i) => (
                <TableRow key={`${r.name}-${r.phone}-${i}`} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      CPF: {maskCpf(r.cpf)}
                      {r.householdSize ? ` · ${r.householdSize} na família` : ''}
                      {r.income != null
                        ? ` · Renda ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(r.income)}`
                        : ''}
                    </Typography>
                    {r.address && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        {r.address}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>{r.phone || '—'}</TableCell>
                  <TableCell>
                    {r.source}
                    {r.blocked && (
                      <Chip label="bloqueado" size="small" color="error" sx={{ ml: 1 }} />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {r.phone ? (
                      r.blocked ? (
                        <Button
                          size="small"
                          color="inherit"
                          onClick={() => unblock(r.phone!)}
                        >
                          Desbloquear
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          startIcon={<BlockIcon />}
                          onClick={() => setPendingBlock(r)}
                        >
                          Bloquear
                        </Button>
                      )
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        Sem telefone
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Typography variant="h6" sx={{ mb: 1 }}>
        Telefones bloqueados ({blocked.length})
      </Typography>
      <TableContainer component={Paper}>
        <Table size="small">
          <TableBody>
            {blocked.length === 0 && (
              <TableRow>
                <TableCell>
                  <Typography variant="body2" color="text.secondary">
                    Nenhum telefone bloqueado.
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {blocked.map((phone) => (
              <TableRow key={phone} hover>
                <TableCell>{phone}</TableCell>
                <TableCell align="right">
                  <Tooltip title="Desbloquear">
                    <IconButton size="small" color="error" onClick={() => unblock(phone)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={pendingBlock !== null} onClose={() => setPendingBlock(null)}>
        <DialogTitle>Confirmar bloqueio</DialogTitle>
        <DialogContent>
          <Typography>
            Bloquear <strong>{pendingBlock?.name}</strong>
            {pendingBlock?.phone ? ` — ${pendingBlock.phone}` : ''}?
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {pendingBlock?.source ? `Origem: ${pendingBlock.source}. ` : ''}
            Essa pessoa não poderá se cadastrar nem avançar na triagem em nenhum ano.
            Confira se é a pessoa certa antes de confirmar.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingBlock(null)}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={confirmBlock}>
            Sim, bloquear
          </Button>
        </DialogActions>
      </Dialog>
    </PageShell>
  )
}

export default BlockedPage
