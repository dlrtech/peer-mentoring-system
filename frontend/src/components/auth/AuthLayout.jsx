// Giriş ve kayıt ekranlarının ortak düzeni (sorumlu: Berat).
// Geniş ekranda solda uygulamanın özü (iki daire + kısa maddeler), sağda form kartı.
// 880 px altında yalnız form kalır; sol panel süs olduğu için dar ekranda gösterilmez.

import PeerVenn from '../PeerVenn.jsx'

export default function AuthLayout({ title, points, children }) {
  return (
    <main className="auth-layout">
      <aside className="auth-aside" aria-label="Akran Mentörlük hakkında">
        <PeerVenn className="venn-small" />
        <p className="auth-aside-title">{title}</p>
        <ul className="auth-points">
          {points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </aside>
      <div className="auth-main">{children}</div>
    </main>
  )
}
