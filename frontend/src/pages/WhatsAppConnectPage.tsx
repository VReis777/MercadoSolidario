import { useEffect, useRef, useState } from 'react'
import { Box, Card, CardContent, CircularProgress, Container, Typography } from '@mui/material'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import QRCode from 'qrcode'

interface LinkState {
  status: string
  qr: string | null
  updatedAt: string | null
}

function WhatsAppConnectPage() {
  const key = new URLSearchParams(window.location.search).get('key') || ''
  const [state, setState] = useState<LinkState | null>(null)
  const [qrImage, setQrImage] = useState('')
  const [error, setError] = useState('')
  const keyRef = useRef(key)

  useEffect(() => {
    if (!keyRef.current) {
      setError('Link inválido — falta a chave de acesso.')
      return
    }
    let cancelled = false

    const poll = async () => {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/api/public/whatsapp-link/qr?key=${encodeURIComponent(keyRef.current)}`
        )
        if (!response.ok) throw new Error('http ' + response.status)
        const data: LinkState = await response.json()
        if (cancelled) return
        setState(data)
        setError('')
        if (data.qr) {
          const url = await QRCode.toDataURL(data.qr, { width: 360, margin: 2 })
          if (!cancelled) setQrImage(url)
        }
      } catch {
        if (!cancelled) setError('Não foi possível carregar o QR code. Tente novamente em instantes.')
      }
    }

    void poll()
    const timer = setInterval(poll, 5000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [])

  const connected = state?.status === 'CONNECTED'
  const hasQr = Boolean(state?.qr)

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2 }}>
      <Container maxWidth="sm">
        <Card>
          <CardContent sx={{ textAlign: 'center', py: 4 }}>
            <WhatsAppIcon sx={{ fontSize: 56, color: '#25D366', mb: 1 }} />
            <Typography variant="h5" fontWeight={700} gutterBottom>
              Conectar WhatsApp — Mercado Solidário
            </Typography>

            {connected ? (
              <>
                <CheckCircleIcon sx={{ fontSize: 64, color: 'success.main', my: 2 }} />
                <Typography variant="h6" color="success.main">
                  WhatsApp conectado com sucesso!
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  A sessão está ativa. Pode fechar esta página.
                </Typography>
              </>
            ) : error ? (
              <Typography color="error" sx={{ mt: 2 }}>{error}</Typography>
            ) : !hasQr ? (
              <Box sx={{ my: 4 }}>
                <CircularProgress />
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                  Aguardando o QR code ser gerado...
                </Typography>
              </Box>
            ) : (
              <>
                <Typography variant="body1" sx={{ mb: 2 }}>
                  Escaneie o QR code abaixo com o WhatsApp do Mercado Solidário.
                  <br />
                  <Box component="span" fontWeight={700}>Ele atualiza sozinho — escaneie o mais recente.</Box>
                </Typography>
                {qrImage && (
                  <Box
                    component="img"
                    src={qrImage}
                    alt="QR code de pareamento do WhatsApp"
                    sx={{ width: 360, maxWidth: '100%', border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1, bgcolor: '#fff' }}
                  />
                )}
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 2 }}>
                  WhatsApp → Aparelhos conectados → Conectar aparelho
                </Typography>
              </>
            )}
          </CardContent>
        </Card>
      </Container>
    </Box>
  )
}

export default WhatsAppConnectPage
