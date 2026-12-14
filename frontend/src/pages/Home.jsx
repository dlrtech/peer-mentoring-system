// Ana sayfa (sorumlu: Berat). Rota: /
// Giriş yapmamış kullanıcı: tanıtım (components/home/Landing.jsx).
// Giriş yapmış kullanıcı: sıradaki randevu, yapılacaklar, Ders al / Ders ver (Dashboard.jsx).

import { useAuth } from '../auth/AuthContext.jsx'
import Dashboard from '../components/home/Dashboard.jsx'
import Landing from '../components/home/Landing.jsx'

export default function Home() {
  const { isAuthenticated } = useAuth()
  return isAuthenticated ? <Dashboard /> : <Landing />
}
