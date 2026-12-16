import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthContext.jsx'
import Navbar from './components/Navbar.jsx'
import { UnreadCountProvider } from './notifications/UnreadCountContext.jsx'
import Account from './pages/Account.jsx'
import AdminPanel from './pages/AdminPanel.jsx'
import AppointmentRequest from './pages/AppointmentRequest.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import MentorAppointments from './pages/MentorAppointments.jsx'
import MentorProfile from './pages/MentorProfile.jsx'
import MentorSearch from './pages/MentorSearch.jsx'
import Notifications from './pages/Notifications.jsx'
import MyAppointments from './pages/MyAppointments.jsx'
import AppointmentMessages from './pages/AppointmentMessages.jsx'
import Register from './pages/Register.jsx'
import VerifyEmail from './pages/VerifyEmail.jsx'

// Sayfa rotaları bu dosyada toplanır (sorumlu: Berat).
// Kural: bir sayfa yalnızca ilgili modülü develop'a merge edildikten sonra buraya import edilir.

// Giriş yapmamış kullanıcıyı /login'e gönderir; girişten sonra geldiği sayfaya döner.
function RequireAuth() {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

function NotFound() {
  return (
    <main className="container not-found">
      <h1>Sayfa bulunamadı</h1>
      <p className="text-muted">
        Aradığın sayfa yok veya taşınmış olabilir. Adresi kontrol et ya da aşağıdan devam et.
      </p>
      <div className="actions">
        <Link to="/" className="btn btn-primary">
          Ana sayfaya dön
        </Link>
        <Link to="/mentor/search" className="btn btn-secondary">
          Mentör ara
        </Link>
      </div>
    </main>
  )
}

export default function App() {
  return (
    <UnreadCountProvider>
      <Navbar />
      <div id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />
          {/* E-postadaki doğrulama bağlantısı; giriş gerektirmez (Dilara, PR #17) */}
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route element={<RequireAuth />}>
            {/* Giriş gerektiren sayfalar (Miraç, PR #3) */}
            <Route path="/mentor/profile" element={<MentorProfile />} />
            <Route path="/mentor/search" element={<MentorSearch />} />
            {/* Bildirimler (Miraç, Faz 4) */}
            <Route path="/notifications" element={<Notifications />} />
            {/* Mentör takvimi ve gelen talepler (Miraç, Faz 4) */}
            <Route path="/mentor/randevular" element={<MentorAppointments />} />
            {/* UC-4 randevu talebi (Berat) */}
            <Route path="/mentors/:mentorId/randevu-talebi" element={<AppointmentRequest />} />
            <Route path="/randevularim" element={<MyAppointments />} />
            <Route path="/randevular/:appointmentId/mesajlar" element={<AppointmentMessages />} />
            {/* Hesap yönetimi (Dilara, Faz 5) */}
            <Route path="/hesabim" element={<Account />} />
            {/* Yönetim paneli (Miraç, Faz 5); yetkiyi sunucu denetler, menüde bağlantı yok */}
            <Route path="/admin" element={<AdminPanel />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
    </UnreadCountProvider>
  )
}
