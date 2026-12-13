import { Button } from '@mui/material'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import { useNavigate } from 'react-router-dom'
import PublicLanding from '../components/PublicLanding'

function PublicPage() {
  const navigate = useNavigate()

  return (
    <PublicLanding
      onPrimaryAction={(action) => {
        if (action === 'donate') navigate('/doacao')
        if (action === 'company') navigate('/sou-empresa')
        if (action === 'story') navigate('/conheca')
        if (action === 'run') navigate('/run')
        if (action === 'history') navigate('/conheca')
      }}
      onBenefitRequest={() => navigate('/cadastro-beneficiado')}
      extraActions={
        <>
          {/* Reabre em dezembro: pedido público de atendimento
          <Button
            variant="contained"
            onClick={() => navigate('/solicitar-atendimento')}
            sx={{ bgcolor: 'white', color: 'primary.main', mr: 1, mb: 1, '&:hover': { bgcolor: '#f3f3f3' } }}
          >
            Preciso de atendimento
          </Button> */}
          <Button
            variant="contained"
            startIcon={<EmojiEventsIcon />}
            onClick={() => navigate('/colocados')}
            sx={{ bgcolor: 'warning.main', color: 'warning.contrastText', mr: 1, mb: 1, fontWeight: 700, '&:hover': { bgcolor: 'warning.dark' } }}
          >
            Colocados da Corrida
          </Button>
          <Button
            variant="contained"
            onClick={() => navigate('/entrar')}
            sx={{ bgcolor: 'white', color: 'primary.main', mr: 1, mb: 1, '&:hover': { bgcolor: '#f3f3f3' } }}
          >
            Acesso administrativo
          </Button>
        </>
      }
    />
  )
}

export default PublicPage
