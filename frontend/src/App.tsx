import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { ThemeProvider as CustomThemeProvider, useTheme } from './contexts/ThemeContext'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { RoleGuard } from './auth/RoleGuard'
import PublicPage from './pages/PublicPage'
import LandingPage from './pages/LandingPage'
import ConhecaPage from './pages/ConhecaPage'
import RumPage from './pages/RumPage'
import Percurso7kmPage from './pages/Percurso7kmPage'
import RunVerifyPage from './pages/RunVerifyPage'
import BenefitVerifyPage from './pages/BenefitVerifyPage'
import BenefitScanPage from './pages/BenefitScanPage'
import DeliveryPage from './pages/DeliveryPage'
import ContemplatedPage from './pages/ContemplatedPage'
import RunPaymentReturnPage from './pages/RunPaymentReturnPage'
import RunRegistrationsPage from './pages/RunRegistrationsPage'
import RunKitScanPage from './pages/RunKitScanPage'
import RunTimingPage from './pages/RunTimingPage'
import ColocadosPage from './pages/ColocadosPage'
// Inscrições encerradas: import BeneficiaryRegistrationPage from './pages/BeneficiaryRegistrationPage'
import ProjectRegistrationPage from './pages/ProjectRegistrationPage'
import RegistrationUnavailablePage from './pages/RegistrationUnavailablePage'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import FamiliesPage from './pages/FamiliesPage'
import PriorityPage from './pages/PriorityPage'
import StockPage from './pages/StockPage'
import DonationsPage from './pages/DonationsPage'
import PublicDonationPage from './pages/PublicDonationPage'
import DistributionsPage from './pages/DistributionsPage'
// Reabre em dezembro: import RequestHelpPage from './pages/RequestHelpPage'
import ServiceRequestsPage from './pages/ServiceRequestsPage'
import UserManagementPage from './pages/UserManagementPage'
import SetPasswordPage from './pages/SetPasswordPage'
import AuditPage from './pages/AuditPage'
import SponsorsPage from './pages/SponsorsPage'
import ReportsPage from './pages/ReportsPage'
import SettingsPage from './pages/SettingsPage'
// Reabre em dezembro: import BeneficiaryRegistrationPage from './pages/BeneficiaryRegistrationPage'
import CompanyPage from './pages/CompanyPage'
import WhatsAppConnectPage from './pages/WhatsAppConnectPage'
import AppNavbar from './components/AppNavbar'

function LegacyRedirect({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={to + search} replace />
}

const PUBLIC_TRACKED_PATHS = ['/', '/nossahistoria', '/conheca', '/doacao', '/run', '/sou-empresa',
  '/cadastro-beneficiado/internet', '/cadastro-beneficiado/projeto']

// /rum/* redireciona para /run/* preservando o caminho (links/e-mails antigos).
function RumRedirect() {
  const { pathname, search } = useLocation()
  return <Navigate to={pathname.replace(/^\/rum/, '/run') + search} replace />
}

// Conta 1 acesso por pagina por sessao (sem cookies/dados pessoais).
function PageViewTracker() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (!PUBLIC_TRACKED_PATHS.includes(pathname)) return
    const key = `pv:${pathname}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    fetch(`${import.meta.env.VITE_API_URL}/api/public/site-stats/view`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {})
  }, [pathname])
  return null
}

function AppContent() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation()
  const publicPaths = [
    '/',
    '/donate', '/doacao',
    '/request-help', '/solicitar-atendimento',
    '/cadastro-beneficiado', '/cadastro-beneficiado/internet', '/cadastro-beneficiado/projeto',
    '/sou-empresa',
    '/login', '/entrar',
    '/set-password', '/definir-senha',
  ]
  const showPublicNavbar = publicPaths.includes(pathname)

  const protectedRoutes: { legacy: string; path: string; element: ReactNode; roles?: string[] }[] = [
    { legacy: '/audit', path: '/painel', element: <AuditPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/dashboard', path: '/modulos', element: <DashboardPage /> },
    { legacy: '/families', path: '/familias', element: <FamiliesPage /> },
    { legacy: '/priority', path: '/prioridades', element: <PriorityPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'] },
    { legacy: '/stock', path: '/estoque', element: <StockPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/donations', path: '/doacoes', element: <DonationsPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'] },
    { legacy: '/distributions', path: '/distribuicoes', element: <DistributionsPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/service-requests', path: '/solicitacoes', element: <ServiceRequestsPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/sponsors', path: '/patrocinadores', element: <SponsorsPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'] },
    { legacy: '/reports', path: '/relatorios', element: <ReportsPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'] },
    { legacy: '/settings', path: '/configuracoes', element: <SettingsPage />, roles: ['ROLE_ADMIN'] },
    { legacy: '/run-registrations', path: '/inscritosrum', element: <RunRegistrationsPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA'] },
    { legacy: '/run-verify', path: '/verificar-rum', element: <RunKitScanPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/benefit-scan', path: '/verificar-familia', element: <BenefitScanPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/delivery', path: '/cesta', element: <DeliveryPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/contemplated', path: '/contempladas', element: <ContemplatedPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/run-timing', path: '/cronometro', element: <RunTimingPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/run-timing', path: '/cronometro/:modality', element: <RunTimingPage />, roles: ['ROLE_ADMIN', 'ROLE_RH_TESOURARIA', 'ROLE_DIACONO'] },
    { legacy: '/admin/users', path: '/admin/usuarios', element: <UserManagementPage />, roles: ['ROLE_ADMIN'] },
  ]

  return (
    <>
      {showPublicNavbar && <AppNavbar />}
      <PageViewTracker />
      <Routes>
        <Route path="/" element={<PublicPage />} />
        <Route path="/nossahistoria" element={<LandingPage />} />
        <Route path="/conheca" element={<ConhecaPage />} />
        <Route path="/run" element={<RumPage />} />
        <Route path="/percurso7km" element={<Percurso7kmPage />} />
        <Route path="/colocados" element={<ColocadosPage />} />
        <Route path="/run/verificar/:code" element={<RunVerifyPage />} />
        <Route path="/beneficiario/verificar/:code" element={<BenefitVerifyPage />} />
        <Route path="/run/inscricao/:id" element={<RunPaymentReturnPage />} />
        <Route path="/rum/*" element={<RumRedirect />} />
        <Route path="/donate" element={<Navigate to="/doacao" replace />} />
        <Route path="/doacao" element={<PublicDonationPage />} />
        <Route path="/cadastro-beneficiado" element={<RegistrationUnavailablePage />} />
        <Route path="/cadastro-beneficiado/internet" element={<RegistrationUnavailablePage />} />
        <Route path="/cadastro-beneficiado/projeto" element={<ProjectRegistrationPage />} />
        <Route path="/cadastro-beneficiado/:channel" element={<RegistrationUnavailablePage />} />
        <Route path="/sou-empresa" element={<CompanyPage />} />
        <Route path="/conecta" element={<WhatsAppConnectPage />} />
        <Route path="/set-password" element={<LegacyRedirect to="/definir-senha" />} />
        <Route path="/definir-senha" element={<SetPasswordPage />} />
        <Route path="/entrar" element={isAuthenticated ? <Navigate to="/painel" replace /> : <LoginPage />} />
        <Route path="/preview" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<Navigate to="/entrar" replace />} />
        {protectedRoutes.flatMap(({ legacy, path, element, roles }) => [
          <Route key={legacy} path={legacy} element={<Navigate to={path} replace />} />,
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute>
                {roles ? <RoleGuard allowedRoles={roles}>{element}</RoleGuard> : element}
              </ProtectedRoute>
            }
          />,
        ])}
      </Routes>
    </>
  );
}

function App() {
  return (
    <CustomThemeProvider>
      <AppWithTheme />
    </CustomThemeProvider>
  )
}

function AppWithTheme() {
  const { theme } = useTheme();
  
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <Router>
          <AppContent />
        </Router>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
