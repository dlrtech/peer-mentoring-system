// Gün çipleri + saat seçenekleri (UC-4, sorumlu: Berat). Tasarım: ekran-akisi-uc4.md T3, T12.
// - Günler düğmedir (aria-pressed); saatler radio grubudur, ok tuşlarıyla gezilir.
// - Öğrencinin aynı saatte başka aktif randevusu varsa saat pasif görünür ve nedeni yazar (A4).
// Saatler her zaman Türkiye saatiyle gösterilir (dateTime.js).

import { useMemo, useState } from 'react'
import { dayKey, formatTimeRange, groupSlotsByDay } from '../../utils/dateTime.js'

const overlaps = (a, b) =>
  Date.parse(a.starts_at) < Date.parse(b.ends_at) && Date.parse(b.starts_at) < Date.parse(a.ends_at)

// Gün çipindeki sayı yalnızca seçilebilir saatleri sayar (çakışanlar hariç).
const freeLabel = (count) => (count > 0 ? `${count} boş saat` : 'Seçilebilir saat yok')

function initialDay(slots, value) {
  const selected = slots.find((slot) => slot.id === value)
  return selected ? dayKey(selected.starts_at) : null
}

export default function SlotPicker({ slots, busySlots = [], value, onChange, error }) {
  const days = useMemo(() => groupSlotsByDay(slots), [slots])
  const [chosenDay, setChosenDay] = useState(() => initialDay(slots, value))
  // Liste yenilenip seçili gün kaybolursa ilk güne düşülür.
  const day = days.find((item) => item.key === chosenDay) ?? days[0]
  const isBusy = (slot) => busySlots.some((busy) => overlaps(busy, slot))

  return (
    <>
      <fieldset className="booking-fieldset">
        <legend>Gün</legend>
        <div className="day-chips">
          {days.map((item) => (
            <button
              key={item.key}
              type="button"
              className="day-chip"
              aria-pressed={item.key === day.key}
              onClick={() => setChosenDay(item.key)}
            >
              {item.label}
              <span className="day-chip-count">
                {freeLabel(item.slots.filter((slot) => !isBusy(slot)).length)}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset
        id="slot-options"
        className="booking-fieldset"
        aria-describedby={error ? 'slot-error' : undefined}
        aria-invalid={error ? 'true' : undefined}
      >
        <legend>Saat ({day.label})</legend>
        <div className="slot-options">
          {day.slots.map((slot) => {
            const busy = isBusy(slot)
            return (
              <label key={slot.id} className="slot-option" data-busy={busy || undefined}>
                <input
                  type="radio"
                  name="slot"
                  value={slot.id}
                  checked={value === slot.id}
                  disabled={busy}
                  onChange={() => onChange(slot.id)}
                />
                <span>{formatTimeRange(slot.starts_at, slot.ends_at)}</span>
                {busy && <span className="slot-note">Başka randevun var</span>}
              </label>
            )
          })}
        </div>
        {error && (
          <p id="slot-error" className="field-error">
            {error}
          </p>
        )}
      </fieldset>
    </>
  )
}
