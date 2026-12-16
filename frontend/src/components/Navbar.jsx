// Üst menü (sorumlu: Berat). Giriş durumuna göre linkler değişir.
// Linkler uygulamanın iki yüzüne göre gruplanır: "Ders al" ve "Ders ver".
// Dar ekranda (<1080px) gruplar menü düğmesiyle açılan panele taşınır; kullanıcı menüsü her zaman görünür.

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { useUnreadCount } from '../notifications/UnreadCountContext.jsx'
import { isMockMode } from '../services/authApi.js'
import { unreadBadgeText } from '../services/notificationFormat.js'
import { initials } from '../utils/initials.js'

const LINK_GROUPS = [
  {
    label: 'Ders al',
    links: [
      { to: '/mentor/search', text: 'Mentör ara' },
      { to: '/randevularim', text: 'Randevularım' },
    ],
  },
  {
    label: 'Ders ver',
    links: [
      { to: '/mentor/profile', text: 'Mentör profilim' },
      { to: '/mentor/randevular', text: 'Mentör takvimi' },
    ],
  },
]

// İki akranı simgeleyen iç içe iki daire (dekoratif).
function BrandMark() {
  return (
    <svg className="navbar-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="12" cy="16" r="9" fill="var(--color-primary)" />
      <circle cx="20" cy="16" r="9" fill="var(--color-accent)" />
    </svg>
  )
}

// Panel açıkken Escape ve dışarı tıklama onu kapatır.
function useDismiss(open, onClose, containerRef, toggleRef) {
  useEffect(() => {
    if (!open) return undefined
    function onKey(event) {
      if (event.key !== 'Escape') return
      onClose()
      toggleRef.current?.focus()
    }
    function onPointer(event) {
      if (!containerRef.current?.contains(event.target)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open, onClose, containerRef, toggleRef])
}

function UserMenu({ user, onLogout, onOpen }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)
  const buttonRef = useRef(null)
  const panelId = useId()
  const name = user.full_name || user.email
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, containerRef, buttonRef)

  return (
    <div className="user-menu" ref={containerRef}>
      <button
        ref={buttonRef}
        type="button"
        className="user-menu-button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (!open) onOpen()
          setOpen(!open)
        }}
      >
        <span className="avatar" aria-hidden="true">
          {initials(user.full_name, user.email)}
        </span>
        <span className="visually-hidden">Hesap: {name}</span>
      </button>
      <div id={panelId} className="user-menu-panel" hidden={!open}>
        <p className="user-menu-name">{name}</p>
        {user.full_name && <p className="user-menu-email">{user.email}</p>}
        <NavLink to="/hesabim" className="user-menu-link" onClick={close}>
          Hesabım
        </NavLink>
        <button type="button" className="btn btn-secondary btn-small btn-block" onClick={onLogout}>
          Çıkış yap
        </button>
      </div>
    </div>
  )
}

function MenuToggle({ open, onToggle, controls, buttonRef }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="navbar-toggle"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
        <path
          d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span className="visually-hidden">Menü</span>
    </button>
  )
}

function NotificationsLink({ badge }) {
  return (
    <NavLink to="/notifications" className="navbar-link">
      Bildirimler
      {badge && (
        <>
          {' '}
          <span className="badge badge-count">
            {badge} <span className="visually-hidden">okunmamış</span>
          </span>
        </>
      )}
    </NavLink>
  )
}

function MemberLinks({ id, open, onNavigate, badge }) {
  // Panel içindeki bir linke tıklanınca dar ekranda panel kapanır.
  function handleClick(event) {
    if (event.target.closest('a')) onNavigate()
  }

  return (
    <div id={id} className="navbar-menu" data-open={open || undefined} onClick={handleClick}>
      <ul className="navbar-links">
        {LINK_GROUPS.map((group) => (
          <li key={group.label} className="navbar-group">
            <span className="navbar-group-label" aria-hidden="true">
              {group.label}
            </span>
            <ul aria-label={group.label}>
              {group.links.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} className="navbar-link">
                    {link.text}
                  </NavLink>
                </li>
              ))}
            </ul>
          </li>
        ))}
        <li className="navbar-group navbar-group-single">
          <NotificationsLink badge={badge} />
        </li>
      </ul>
    </div>
  )
}

function GuestLinks() {
  return (
    <ul className="navbar-links navbar-guest">
      <li>
        <NavLink to="/login" className="navbar-link">
          Giriş yap
        </NavLink>
      </li>
      <li>
        <NavLink to="/register" className="btn btn-primary btn-small">
          Kayıt ol
        </NavLink>
      </li>
    </ul>
  )
}

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth()
  const navigate = useNavigate()
  const { unreadCount } = useUnreadCount()
  const badge = unreadBadgeText(unreadCount)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()
  const navRef = useRef(null)
  const toggleRef = useRef(null)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  useDismiss(menuOpen, closeMenu, navRef, toggleRef)

  function handleLogout() {
    setMenuOpen(false)
    logout()
    navigate('/', { replace: true })
  }

  return (
    <header className="navbar">
      <a href="#main" className="skip-link">
        İçeriğe geç
      </a>
      <nav className="navbar-inner" aria-label="Ana menü" ref={navRef}>
        <NavLink to="/" className="navbar-brand" end>
          <BrandMark />
          Akran Mentörlük
        </NavLink>

        {isMockMode && (
          <span className="badge badge-warning" title="VITE_USE_MOCK=true">
            Örnek veri modu
          </span>
        )}

        {isAuthenticated ? (
          <>
            <MemberLinks id={menuId} open={menuOpen} onNavigate={closeMenu} badge={badge} />
            <UserMenu user={user} onLogout={handleLogout} onOpen={closeMenu} />
            <MenuToggle
              open={menuOpen}
              onToggle={() => setMenuOpen((value) => !value)}
              controls={menuId}
              buttonRef={toggleRef}
            />
          </>
        ) : (
          <GuestLinks />
        )}
      </nav>
    </header>
  )
}
