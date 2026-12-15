import { Button, Card, CardContent, Container, Typography } from '@mui/material'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import { Link as RouterLink } from 'react-router-dom'

function RegistrationUnavailablePage() {
  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Card>
        <CardContent sx={{ textAlign: 'center', py: 5 }}>
          <ErrorOutlineIcon color="error" sx={{ fontSize: 56, mb: 2 }} />
          <Typography variant="h5" gutterBottom fontWeight={700}>
            Página indisponível
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Este endereço de cadastro não está mais ativo. Se você recebeu um link de
            inscrição, utilize o link mais recente enviado pela equipe.
          </Typography>
          <Button component={RouterLink} to="/" variant="contained">
            Voltar à página inicial
          </Button>
        </CardContent>
      </Card>
    </Container>
  )
}

export default RegistrationUnavailablePage
