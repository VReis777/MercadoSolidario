import { useEffect, useState } from 'react'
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
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import EditIcon from '@mui/icons-material/Edit'
import DeleteIcon from '@mui/icons-material/Delete'
import AddIcon from '@mui/icons-material/Add'
import PersonIcon from '@mui/icons-material/Person'
import MoneyIcon from '@mui/icons-material/Money'
import HomeIcon from '@mui/icons-material/Home'
import DescriptionIcon from '@mui/icons-material/Description'
import QrCodeIcon from '@mui/icons-material/QrCode'
import SendIcon from '@mui/icons-material/Send'
import PriorityHighIcon from '@mui/icons-material/PriorityHigh'
import BlockIcon from '@mui/icons-material/Block'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import { styled } from '@mui/material/styles'
import familyService, { BenefitQrResponse, BenefitQrSendItem } from '../services/familyService'
import priorityService from '../services/priorityService'
import { Family, FamilyMember, FamilyMemberRequest } from '../types/family'
import { getApiErrorMessage } from '../utils/apiError'
import { maskCpf } from '../utils/cpf'
import FamilyMemberForm from './FamilyMemberForm'

const DetailRow = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: theme.spacing(1, 0),
  borderBottom: `1px solid ${theme.palette.divider}`,
  flexWrap: 'wrap',
}))

const DetailLabel = styled(Typography)(({ theme }) => ({
  fontWeight: 600,
  color: theme.palette.text.secondary,
}))

interface FamilyDetailsProps {
  open: boolean
  onClose: () => void
  family: Family | null
  onEdit: () => void
  onUpdated: () => void
  userRoles: string[]
}

function FamilyDetails({ open, onClose, family, onEdit, onUpdated, userRoles }: FamilyDetailsProps) {
  const fullScreen = useMediaQuery('(max-width:599px)')
  const [status, setStatus] = useState(family?.status || '')
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [statusError, setStatusError] = useState('')
  const [members, setMembers] = useState<FamilyMember[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [savingMember, setSavingMember] = useState(false)
  const [loadingMemberId, setLoadingMemberId] = useState<number | null>(null)
  const [deletingMember, setDeletingMember] = useState(false)
  const [memberFormError, setMemberFormError] = useState('')
  const [selectedMember, setSelectedMember] = useState<FamilyMember | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<FamilyMember | null>(null)
  const [feedback, setFeedback] = useState('')
  const [benefitQr, setBenefitQr] = useState<BenefitQrResponse | null>(null)
  const [qrLoading, setQrLoading] = useState(false)
  const [sendingQr, setSendingQr] = useState(false)
  const [qrError, setQrError] = useState('')
  const [qrMessage, setQrMessage] = useState('')
  const [waiverOpen, setWaiverOpen] = useState(false)
  const [waiverNote, setWaiverNote] = useState('')
  const [marking, setMarking] = useState(false)

  const canEdit = userRoles.some((role) => ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'].includes(role))
  const canSeeFullCpf = userRoles.some((role) => ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'].includes(role))

  const statusColors: Record<string, string> = {
    CADASTRADA: '#2196F3',
    EM_ANALISE: '#FF9800',
    APROVADA: '#4CAF50',
    CONTEMPLADA: '#9C27B0',
    EM_ATENDIMENTO: '#2196F3',
    ATENDIDA: '#00BCD4',
    INATIVA: '#9E9E9E',
    CANCELADA: '#F44336',
  }

  const loadMembers = async () => {
    if (!family?.id) return
    setMembersLoading(true)
    setMembersError('')
    try {
      const data = await familyService.listMembers(family.id)
      setMembers(data)
    } catch (error) {
      setMembersError(getApiErrorMessage(error, 'Não foi possível carregar os membros.'))
    } finally {
      setMembersLoading(false)
    }
  }

  useEffect(() => {
    setStatus(family?.status || '')
    setStatusError('')
    setBenefitQr(null)
    setQrError('')
    setQrMessage('')
    if (open && family?.id) {
      loadMembers()
    }
  }, [open, family?.id, family?.status])

  const loadBenefitQr = async () => {
    if (!family?.id) return
    setQrLoading(true)
    setQrError('')
    try {
      setBenefitQr(await familyService.getBenefitQr(family.id))
    } catch (error) {
      setQrError(getApiErrorMessage(error, 'Não foi possível gerar o QR Code.'))
    } finally {
      setQrLoading(false)
    }
  }

  const sendBenefitQr = async () => {
    if (!family?.id) return
    setSendingQr(true)
    setQrError('')
    setQrMessage('')
    try {
      const results: BenefitQrSendItem[] = await familyService.sendBenefitQr([family.id])
      const item = results[0]
      if (item) {
        const parts: string[] = []
        parts.push(item.whatsappQueued ? 'WhatsApp na fila de envio' : `WhatsApp: ${item.whatsappError || 'não enviado'}`)
        parts.push(item.emailSent ? 'E-mail enviado' : `E-mail: ${item.emailError || 'não enviado'}`)
        setQrMessage(parts.join(' · '))
        if (item.whatsappQueued || item.emailSent) {
          setBenefitQr((prev) => prev ? { ...prev, sentAt: new Date().toISOString() } : prev)
          onUpdated()
        }
      }
    } catch (error) {
      setQrError(getApiErrorMessage(error, 'Não foi possível enviar o QR Code.'))
    } finally {
      setSendingQr(false)
    }
  }

  const toggleWaiver = async (waived: boolean) => {
    if (!family?.id) return
    setMarking(true)
    setQrError('')
    setQrMessage('')
    try {
      await familyService.setBenefitWaiver(family.id, waived, waiverNote)
      setWaiverOpen(false)
      setWaiverNote('')
      setQrMessage(waived
        ? 'Família marcada como "abriu mão do benefício" — fora da disputa.'
        : 'Família voltou a concorrer ao benefício.')
      onUpdated()
    } catch (error) {
      setQrError(getApiErrorMessage(error, 'Não foi possível atualizar a marcação.'))
    } finally {
      setMarking(false)
    }
  }

  const contemplate = async () => {
    if (!family?.id) return
    setMarking(true)
    setQrError('')
    setQrMessage('')
    try {
      await familyService.contemplate(family.id)
      setStatus('CONTEMPLADA')
      setQrMessage('Família contemplada — entrou no benefício.')
      onUpdated()
    } catch (error) {
      setQrError(getApiErrorMessage(error, 'Não foi possível contemplar a família.'))
    } finally {
      setMarking(false)
    }
  }

  const togglePriority = async () => {
    if (!family?.id) return
    const hasPriority = Number(family.priorityAdjustment || 0) > 0
    setMarking(true)
    setQrError('')
    setQrMessage('')
    try {
      if (hasPriority) {
        await priorityService.adjustPriority(family.id, 0, 'Prioridade removida pela equipe')
        setQrMessage('Prioridade removida — família volta ao score normal.')
      } else {
        await priorityService.adjustPriority(family.id, 1000, 'Prioridade marcada pela equipe')
        setQrMessage('Família marcada como prioridade máxima no ranking.')
      }
      onUpdated()
    } catch (error) {
      setQrError(getApiErrorMessage(error, 'Não foi possível atualizar a prioridade.'))
    } finally {
      setMarking(false)
    }
  }

  const displayCpf = (cpf?: string) => {
    if (!cpf) return '-'
    return canSeeFullCpf ? cpf : maskCpf(cpf)
  }

  const formatDate = (dateString?: string): string => {
    if (!dateString) return '-'
    return new Date(dateString).toLocaleDateString('pt-BR')
  }

  const handleStatusChange = async () => {
    if (!canEdit || !family) return
    setUpdatingStatus(true)
    setStatusError('')
    try {
      await familyService.updateStatus(family.id, status)
      family.status = status
      setFeedback('Status atualizado.')
      onUpdated()
    } catch (error) {
      setStatusError(getApiErrorMessage(error, 'Erro ao alterar status. Verifique se a transição é válida.'))
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleSaveMember = async (data: FamilyMemberRequest) => {
    if (!family) return
    setSavingMember(true)
    setMemberFormError('')
    try {
      let savedMember: FamilyMember
      if (selectedMember) {
        savedMember = await familyService.updateMember(family.id, selectedMember.id, data)
        setMembers((current) => current.map((member) =>
          member.id === savedMember.id ? savedMember : member
        ))
        setFeedback('Membro atualizado.')
      } else {
        savedMember = await familyService.addMember(family.id, data)
        setMembers((current) => [savedMember, ...current])
        setFeedback('Membro adicionado.')
      }
      setFormOpen(false)
      setSelectedMember(null)
      onUpdated()
    } catch (error) {
      setMemberFormError(getApiErrorMessage(error, 'Não foi possível salvar o membro.'))
      throw error
    } finally {
      setSavingMember(false)
    }
  }

  const handleEditMember = async (member: FamilyMember) => {
    if (!family) return
    setLoadingMemberId(member.id)
    setMembersError('')
    try {
      const details = await familyService.getMember(family.id, member.id)
      setSelectedMember(details)
      setMemberFormError('')
      setFormOpen(true)
    } catch (error) {
      setMembersError(getApiErrorMessage(error, 'Não foi possível carregar os dados do membro.'))
    } finally {
      setLoadingMemberId(null)
    }
  }

  const handleDeleteMember = async () => {
    if (!family || !confirmDelete) return
    setDeletingMember(true)
    setMembersError('')
    try {
      await familyService.deleteMember(family.id, confirmDelete.id)
      setMembers((current) => current.filter((member) => member.id !== confirmDelete.id))
      setFeedback('Membro removido.')
      setConfirmDelete(null)
      onUpdated()
    } catch (error) {
      setMembersError(getApiErrorMessage(error, 'Não foi possível remover o membro.'))
      setConfirmDelete(null)
    } finally {
      setDeletingMember(false)
    }
  }

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth fullScreen={fullScreen}>
        <DialogTitle>
          <Box display="flex" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">Detalhes da Família</Typography>
            <IconButton onClick={onClose} aria-label="Fechar">
              <CloseIcon />
            </IconButton>
          </Box>
        </DialogTitle>
        <DialogContent>
          {statusError && (
            <Alert severity="error" sx={{ mb: 2 }}>{statusError}</Alert>
          )}

          <Box sx={{ mb: 3 }}>
            <Chip
              label={status}
              sx={{
                backgroundColor: statusColors[status] || '#999',
                color: 'white',
                fontWeight: 600,
              }}
            />
          </Box>

          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                <PersonIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 1 }} />
                Responsável
              </Typography>
              <DetailRow>
                <DetailLabel>Nome:</DetailLabel>
                <Typography fontWeight={500}>{family?.responsibleName}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>CPF:</DetailLabel>
                <Typography fontWeight={500}>{displayCpf(family?.cpf)}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Cônjuge:</DetailLabel>
                <Typography fontWeight={500}>{family?.spouseName || '-'}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Telefone:</DetailLabel>
                <Typography fontWeight={500}>{family?.phone || '-'}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>E-mail:</DetailLabel>
                <Typography fontWeight={500}>{family?.email || '-'}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Endereço:</DetailLabel>
                <Typography fontWeight={500}>{family?.address || '-'}</Typography>
              </DetailRow>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                <HomeIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 1 }} />
                Composição
              </Typography>
              <DetailRow>
                <DetailLabel>Pessoas na residência:</DetailLabel>
                <Typography fontWeight={500}>{family?.householdSize}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Dependentes:</DetailLabel>
                <Typography fontWeight={500}>{family?.dependents || 0}</Typography>
              </DetailRow>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                <MoneyIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 1 }} />
                Situação Financeira
              </Typography>
              <DetailRow>
                <DetailLabel>Renda familiar:</DetailLabel>
                <Typography fontWeight={500}>
                  R$ {family?.totalIncome?.toFixed(2) || '0,00'}
                </Typography>
              </DetailRow>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                <DescriptionIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 1 }} />
                Solicitação
              </Typography>
              <DetailRow>
                <DetailLabel>Motivo:</DetailLabel>
                <Typography fontWeight={500}>{family?.requestReason?.replace(/_/g, ' ') || '-'}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Origem:</DetailLabel>
                <Typography fontWeight={500}>{family?.origin?.replace(/_/g, ' ') || '-'}</Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Canal:</DetailLabel>
                <Typography fontWeight={500}>
                  {family?.registrationChannel === 'INSTAGRAM' ? 'Instagram' : family?.registrationChannel === 'PROJETO' ? 'Projeto/Indicação' : family?.registrationChannel === 'SITE' ? 'Site' : (family?.registrationChannel || '-')}
                </Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Indicado por:</DetailLabel>
                <Typography fontWeight={500}>{family?.referrerName || '-'}</Typography>
              </DetailRow>
              {family?.referralCoordinator && (
                <DetailRow>
                  <DetailLabel>Responsável pelo projeto:</DetailLabel>
                  <Typography fontWeight={500}>{family.referralCoordinator}</Typography>
                </DetailRow>
              )}
              <DetailRow>
                <DetailLabel>Crianças:</DetailLabel>
                <Typography fontWeight={500}>
                  {family?.hasChildren ? `Sim — idades: ${family?.childrenAges || '-'}` : 'Não'}
                </Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Idosos:</DetailLabel>
                <Typography fontWeight={500}>
                  {family?.hasElderly ? `Sim — idades: ${family?.elderlyAges || '-'}` : 'Não'}
                </Typography>
              </DetailRow>
              <DetailRow>
                <DetailLabel>Benefício:</DetailLabel>
                <Typography fontWeight={500}>
                  {family?.receivesBenefit ? `Sim — ${family?.benefitDetails || '-'}` : 'Não'}
                </Typography>
              </DetailRow>
            </Grid>

            <Grid item xs={12}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>Observações</Typography>
              <Typography variant="body2" color="text.secondary">
                {family?.observations || 'Nenhuma observação'}
              </Typography>
            </Grid>

            {family?.previousBeneficiary && (
              <Grid item xs={12}>
                <Alert severity="info" sx={{ mt: 2 }}>
                  <Typography variant="subtitle2" fontWeight={600}>
                    Beneficiário em anos anteriores
                  </Typography>
                  {family.previousBeneficiaryYears && (
                    <Typography variant="body2">
                      Anos: {family.previousBeneficiaryYears}
                    </Typography>
                  )}
                  {family.previousBeneficiaryNotes && (
                    <Typography variant="body2" sx={{ mt: 1 }}>
                      {family.previousBeneficiaryNotes}
                    </Typography>
                  )}
                </Alert>
              </Grid>
            )}
          </Grid>

          {canEdit && (
            <Box sx={{ mt: 3, p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                <QrCodeIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 1 }} />
                QR Code de Beneficiado
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Gerado somente para famílias selecionadas como beneficiadas. O QR abre a página de
                verificação no celular da família — o código vale uma vez por família.
              </Typography>
              {qrError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setQrError('')}>{qrError}</Alert>}
              {qrMessage && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setQrMessage('')}>{qrMessage}</Alert>}
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                <Button
                  variant="outlined"
                  startIcon={qrLoading ? <CircularProgress size={18} /> : <QrCodeIcon />}
                  onClick={loadBenefitQr}
                  disabled={qrLoading || sendingQr}
                >
                  {benefitQr ? 'Recarregar QR' : 'Gerar QR Code'}
                </Button>
                {benefitQr && (
                  <Button
                    variant="contained"
                    startIcon={sendingQr ? <CircularProgress size={18} color="inherit" /> : <SendIcon />}
                    onClick={sendBenefitQr}
                    disabled={sendingQr || qrLoading}
                  >
                    {sendingQr ? 'Enviando…' : 'Enviar por WhatsApp e e-mail'}
                  </Button>
                )}
              </Box>
              {benefitQr && (
                <Box sx={{ mt: 2, display: 'flex', gap: 2, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <Box
                    component="img"
                    src={benefitQr.qrCodeDataUri}
                    alt="QR Code de verificação do benefício"
                    sx={{ width: 180, height: 180, bgcolor: '#fff', p: 1, borderRadius: 1 }}
                  />
                  <Box sx={{ flex: 1, minWidth: 220 }}>
                    <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                      <strong>Link de verificação:</strong><br />{benefitQr.verifyUrl}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      Código: {benefitQr.benefitCode}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {benefitQr.sentAt
                        ? `Último envio: ${new Date(benefitQr.sentAt).toLocaleString('pt-BR')}`
                        : 'Ainda não enviado'}
                    </Typography>
                    {!(family?.phone || family?.email) && (
                      <Alert severity="warning" sx={{ mt: 1 }}>
                        Esta família não tem telefone nem e-mail — cadastre pelo botão Editar antes de enviar.
                      </Alert>
                    )}
                  </Box>
                </Box>
              )}
            </Box>
          )}

          {canEdit && (
            <Box sx={{ mt: 3, p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                Marcações rápidas
              </Typography>
              {family?.waivesBenefit && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  Abriu mão do benefício
                  {family.waivesBenefitNote ? ` — ${family.waivesBenefitNote}` : ''}
                  {family.waivesBenefitAt
                    ? ` (${new Date(family.waivesBenefitAt).toLocaleDateString('pt-BR')})`
                    : ''}
                </Alert>
              )}
              {Number(family?.priorityAdjustment || 0) > 0 && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  Prioridade marcada{family?.priorityAdjustmentNote ? ` — ${family.priorityAdjustmentNote}` : ''}
                </Alert>
              )}
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                {!['CONTEMPLADA', 'EM_ATENDIMENTO', 'ATENDIDA', 'CANCELADA', 'INATIVA'].includes(status) && (
                  <Button
                    variant="contained" color="success"
                    startIcon={marking ? <CircularProgress size={18} color="inherit" /> : <EmojiEventsIcon />}
                    onClick={() => void contemplate()}
                    disabled={marking}
                  >
                    Contemplar agora
                  </Button>
                )}
                {family?.waivesBenefit ? (
                  <Button
                    variant="outlined" color="success"
                    startIcon={marking ? <CircularProgress size={18} /> : undefined}
                    onClick={() => void toggleWaiver(false)}
                    disabled={marking}
                  >
                    Voltar a concorrer
                  </Button>
                ) : (
                  <Button
                    variant="outlined" color="error"
                    startIcon={marking ? <CircularProgress size={18} /> : <BlockIcon />}
                    onClick={() => setWaiverOpen(true)}
                    disabled={marking}
                  >
                    Abre mão do benefício
                  </Button>
                )}
                <Button
                  variant={Number(family?.priorityAdjustment || 0) > 0 ? 'outlined' : 'contained'}
                  color="warning"
                  startIcon={marking ? <CircularProgress size={18} color="inherit" /> : <PriorityHighIcon />}
                  onClick={() => void togglePriority()}
                  disabled={marking}
                >
                  {Number(family?.priorityAdjustment || 0) > 0 ? 'Remover prioridade' : 'Marcar como prioridade'}
                </Button>
              </Box>
            </Box>
          )}

          <Divider sx={{ my: 3 }} />

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 2 }}>
            <Typography variant="h6">Membros da Família</Typography>
            {canEdit && (
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => {
                  setSelectedMember(null)
                  setMemberFormError('')
                  setFormOpen(true)
                }}
              >
                Adicionar membro
              </Button>
            )}
          </Box>

          {membersError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMembersError('')}>
              {membersError}
            </Alert>
          )}

          {membersLoading ? (
            <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress /></Box>
          ) : members.length === 0 ? (
            <Typography variant="body2" color="text.secondary">Nenhum membro cadastrado</Typography>
          ) : (
            <Grid container spacing={2}>
              {members.map((member) => (
                <Grid item xs={12} md={6} key={member.id}>
                  <Box sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                    <Typography fontWeight={700}>{member.name}</Typography>
                    <Typography variant="body2">{member.relationship || 'Parentesco não informado'}</Typography>
                    <Typography variant="body2">Nascimento: {member.birthDate ? formatDate(member.birthDate) : '-'}</Typography>
                    <Typography variant="body2">CPF: {member.cpf ? maskCpf(member.cpf) : '-'}</Typography>
                    {canSeeFullCpf && member.observations && (
                      <Typography variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                        <strong>Observações:</strong> {member.observations}
                      </Typography>
                    )}
                    {canEdit && (
                      <Box sx={{ mt: 1, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <Button
                          size="medium"
                          startIcon={<EditIcon />}
                          onClick={() => handleEditMember(member)}
                          disabled={loadingMemberId !== null || deletingMember}
                        >
                          {loadingMemberId === member.id ? 'Carregando...' : 'Editar'}
                        </Button>
                        <Button
                          size="medium"
                          color="error"
                          startIcon={<DeleteIcon />}
                          onClick={() => setConfirmDelete(member)}
                          disabled={loadingMemberId !== null || deletingMember}
                        >
                          Remover
                        </Button>
                      </Box>
                    )}
                  </Box>
                </Grid>
              ))}
            </Grid>
          )}

          {canEdit && (
            <Box sx={{ mt: 3 }}>
              <Divider sx={{ mb: 2 }} />
              <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                Alterar Status
              </Typography>
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  label="Status"
                  disabled={updatingStatus}
                >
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
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
          {canEdit && (
            <Button onClick={onEdit} variant="outlined" startIcon={<EditIcon />}>
              Editar
            </Button>
          )}
          {canEdit && (
            <Button onClick={handleStatusChange} variant="contained" disabled={updatingStatus}>
              {updatingStatus ? 'Atualizando...' : 'Alterar Status'}
            </Button>
          )}
          <Button onClick={onClose}>Fechar</Button>
        </DialogActions>
      </Dialog>

      <FamilyMemberForm
        open={formOpen}
        member={selectedMember}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSaveMember}
        loading={savingMember}
        error={memberFormError}
      />

      <Dialog open={Boolean(confirmDelete)} onClose={() => setConfirmDelete(null)} fullWidth maxWidth="xs">
        <DialogTitle>Remover membro</DialogTitle>
        <DialogContent>
          <Typography>
            Tem certeza que deseja remover este membro? Essa ação não poderá ser desfeita.
          </Typography>
          {membersError && (
            <Alert severity="error" sx={{ mt: 2 }}>{membersError}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(null)} disabled={deletingMember}>Cancelar</Button>
          <Button color="error" variant="contained" onClick={handleDeleteMember} disabled={deletingMember}>
            {deletingMember ? 'Removendo...' : 'Remover'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={waiverOpen} onClose={() => setWaiverOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Abre mão do benefício</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            {family?.responsibleName} sai da disputa de contemplação neste ciclo.
            Você pode reverter depois com "Voltar a concorrer".
          </Typography>
          <TextField
            fullWidth
            size="small"
            label="Motivo (opcional)"
            value={waiverNote}
            onChange={(e) => setWaiverNote(e.target.value)}
            inputProps={{ maxLength: 500 }}
            placeholder="Ex.: não precisa este ano"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setWaiverOpen(false)} disabled={marking}>Cancelar</Button>
          <Button color="error" variant="contained" onClick={() => void toggleWaiver(true)} disabled={marking}>
            {marking ? 'Salvando...' : 'Confirmar'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(feedback)}
        autoHideDuration={4000}
        onClose={() => setFeedback('')}
        message={feedback}
      />
    </>
  )
}

export default FamilyDetails
