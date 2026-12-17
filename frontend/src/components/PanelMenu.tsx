import { useState } from 'react'
import {
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
} from '@mui/material'
import MenuIcon from '@mui/icons-material/Menu'
import CloseIcon from '@mui/icons-material/Close'
import PublicIcon from '@mui/icons-material/Public'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { panelModules } from './panelModules'

const drawerWidth = 280

/** Botão ☰ + gaveta com os módulos do painel — visível em todas as páginas. */
function PanelMenu() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { hasAnyRole } = useAuth()

  const modules = panelModules.filter((m) => hasAnyRole(m.requiredRoles))

  const go = (path: string) => {
    setOpen(false)
    navigate(path)
  }

  return (
    <>
      <IconButton
        color="inherit"
        onClick={() => setOpen(true)}
        aria-label="Abrir menu do painel"
        sx={{ mr: { xs: 0.5, sm: 1 } }}
      >
        <MenuIcon />
      </IconButton>
      <Drawer
        variant="temporary"
        open={open}
        onClose={() => setOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{ '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth } }}
      >
        <Box>
          <Toolbar sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2 }}>
            <Typography variant="h6" noWrap component="div" sx={{ fontWeight: 700, color: 'primary.main' }}>
              MERCADO SOLIDÁRIO
            </Typography>
            <IconButton onClick={() => setOpen(false)} aria-label="Fechar menu">
              <CloseIcon />
            </IconButton>
          </Toolbar>
          <Divider />
          <List sx={{ px: 2 }}>
            {modules.map((module) => (
              <ListItem
                key={module.id}
                button
                onClick={() => go(module.path)}
              >
                <ListItemIcon>{module.icon}</ListItemIcon>
                <ListItemText
                  primary={module.title}
                  secondary={module.description}
                  secondaryTypographyProps={{ variant: 'caption' }}
                />
              </ListItem>
            ))}
          </List>
          <Divider />
          <List sx={{ px: 2 }}>
            <ListItem button onClick={() => go('/')}>
              <ListItemIcon><PublicIcon /></ListItemIcon>
              <ListItemText
                primary="Página pública"
                secondary="Ver o site como visitante"
                secondaryTypographyProps={{ variant: 'caption' }}
              />
            </ListItem>
          </List>
        </Box>
      </Drawer>
    </>
  )
}

export default PanelMenu
