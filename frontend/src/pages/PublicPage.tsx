import { Box } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import PublicLanding from '../components/PublicLanding'

const imgBtnSx = {
  width: { xs: 215, sm: 270 },
  height: 'auto',
  cursor: 'pointer',
  borderRadius: 2,
  boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
  '&:hover': { transform: 'translateY(-3px) scale(1.04)', filter: 'brightness(1.08)' },
  transition: 'all 0.2s ease',
} as const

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
      onBenefitRequest={() => navigate('/cadastro-beneficiado/internet')}
      extraActions={
        <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1.5 }}>
          <Box
            component="img"
            src="/botao-familia.png"
            alt="Inscreva sua família — Mercado Solidário"
            onClick={() => navigate('/cadastro-beneficiado/internet')}
            sx={imgBtnSx}
          />
          <Box
            component="img"
            src="/botao-colocados.png"
            alt="Colocados da corrida — Mercado Solidário Run"
            onClick={() => navigate('/colocados')}
            sx={imgBtnSx}
          />
          <Box
            component="img"
            src="/botao-admin.png"
            alt="Acesso administrativo — Mercado Solidário"
            onClick={() => navigate('/entrar')}
            sx={imgBtnSx}
          />
        </Box>
      }
    />
  )
}

export default PublicPage
