import { useNavigate } from 'react-router-dom'
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,


  Typography,
} from '@mui/material'

import TimerIcon from '@mui/icons-material/Timer'
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun'
import DirectionsWalkIcon from '@mui/icons-material/DirectionsWalk'


function RunTimingIndex() {
  const navigate = useNavigate()

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pt: 2 }}>
        <TimerIcon />
        <Typography variant="h5" sx={{ flexGrow: 1 }}>Cronômetro — Escolher Prova</Typography>
      </Box>

      <Container maxWidth="sm" sx={{ mt: 4 }}>
        <Typography variant="h5" fontWeight={800} textAlign="center" gutterBottom>
          SELECIONE A PROVA
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center" sx={{ mb: 4 }}>
          Clique na prova que vai iniciar para abrir o cronômetro
        </Typography>

        <Card sx={{ mb: 3, cursor: 'pointer', '&:hover': { transform: 'scale(1.02)', transition: 'transform 0.2s' } }}
          onClick={() => navigate('/cronometro/7km')}>
          <CardContent sx={{ textAlign: 'center', py: 4 }}>
            <DirectionsRunIcon sx={{ fontSize: 64, color: 'primary.main', mb: 2 }} />
            <Typography variant="h4" fontWeight={900} color="primary.main">
              7 KM
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
              Corrida • Premiação por gênero
            </Typography>
            <Button
              variant="contained"
              size="large"
              sx={{ mt: 3, px: 6, fontWeight: 800 }}
              startIcon={<DirectionsRunIcon />}
            >
              ABRIR CRONÔMETRO 7KM
            </Button>
          </CardContent>
        </Card>

        <Card sx={{ mb: 3, cursor: 'pointer', '&:hover': { transform: 'scale(1.02)', transition: 'transform 0.2s' } }}
          onClick={() => navigate('/cronometro/3km')}>
          <CardContent sx={{ textAlign: 'center', py: 4 }}>
            <DirectionsWalkIcon sx={{ fontSize: 64, color: 'info.main', mb: 2 }} />
            <Typography variant="h4" fontWeight={900} color="info.main">
              3 KM
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
              Caminhada • Apenas medalha
            </Typography>
            <Button
              variant="contained"
              size="large"
              sx={{ mt: 3, px: 6, fontWeight: 800, bgcolor: 'info.main', '&:hover': { bgcolor: 'info.dark' } }}
              startIcon={<DirectionsWalkIcon />}
            >
              ABRIR CRONÔMETRO 3KM
            </Button>
          </CardContent>
        </Card>
      </Container>
    </Box>
  )
}

export default RunTimingIndex
