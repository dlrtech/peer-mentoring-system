// Ad soyaddan avatar için en fazla iki baş harf üretir (sorumlu: Berat).
// "Ayşe Yılmaz" → "AY", "ayşe" → "A"; ad yoksa e-postanın ilk harfi; hiçbiri yoksa "?".
// Türkçe büyük harf kuralı için toLocaleUpperCase('tr') kullanılır (i → İ).

export function initials(fullName, email) {
  const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  const source =
    words.length > 0
      ? [words[0], words.length > 1 ? words[words.length - 1] : ''].map((w) => w.charAt(0))
      : [(email ?? '').trim().charAt(0)]
  const result = source.join('').toLocaleUpperCase('tr')
  return result || '?'
}

// Avatar rengi kişiye göre sabit kalsın: çift kimlik safran, tek kimlik indigo.
export const avatarTone = (id) => (Number(id) % 2 === 0 ? 'accent' : 'primary')
