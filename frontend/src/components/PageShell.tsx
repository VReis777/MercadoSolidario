import { ReactNode } from 'react'
import { Box, Container, Typography } from '@mui/material'

interface Props {
  title: string
  children: ReactNode
}

/** Estrutura comum das páginas internas: título da página sobre o conteúdo.
 *  A navegação (início/painel/usuário) fica na barra global do site. */
function PageShell({ title, children }: Props) {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pb: 6 }}>
      <Container maxWidth="xl" sx={{ mt: 3 }}>
        <Typography variant="h5" component="h1" fontWeight={700} sx={{ mb: 2 }}>
          {title}
        </Typography>
        {children}
      </Container>
    </Box>
  )
}

export default PageShell
