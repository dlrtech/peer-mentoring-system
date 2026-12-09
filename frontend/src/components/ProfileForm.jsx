// Mentor profili formu (sorumlu: Miraç). Hem profil oluşturmada hem düzenlemede kullanılır.
// Doğrulama, 422 alan hataları ve odak yönetimi burada; isteği gönderen işlev (onSubmit) dışarıdan gelir.
// onSubmit hata fırlatırsa: 422 → alan altında Türkçe mesaj, diğerleri → hata kutusunda error.message.

import { useState } from 'react'
import {
  BIO_MAX,
  DEPARTMENT_MAX,
  FIELD_ORDER,
  INVALID_FIELDS_MESSAGE,
  serverFieldErrors,
  validateProfile,
} from '../services/mentorProfileRules.js'

const EMPTY = { bio: '', department: '' }

function focusFirstError(errors) {
  const first = FIELD_ORDER.find((field) => errors[field])
  if (first) document.getElementById(first)?.focus()
}

// Hata mesajı önce, sayaç sonra okunur (ekran okuyucu).
function describedBy(id, error, hint) {
  const ids = [error && `${id}-error`, hint && `${id}-count`].filter(Boolean)
  return ids.length > 0 ? ids.join(' ') : undefined
}

function TextField({ id, label, error, hint, multiline, ...inputProps }) {
  const Input = multiline ? 'textarea' : 'input'
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Input
        id={id}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={describedBy(id, error, hint)}
        {...inputProps}
      />
      {hint && (
        <span id={`${id}-count`} className="text-muted" style={{ fontSize: '0.875rem' }}>
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className="field-error">
          {error}
        </span>
      )}
    </div>
  )
}

export default function ProfileForm({ initialValues = EMPTY, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(initialValues)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }))

  function showErrors(found, message) {
    setErrors(found)
    setSubmitError(message)
    focusFirstError(found)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const found = validateProfile(form)
    if (Object.keys(found).length > 0) {
      showErrors(found, '')
      return
    }
    setErrors({})
    setSubmitError('')
    setSaving(true)
    try {
      await onSubmit({ bio: form.bio.trim(), department: form.department.trim() })
    } catch (error) {
      if (error.status === 422) showErrors(serverFieldErrors(error), INVALID_FIELDS_MESSAGE)
      else setSubmitError(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {submitError && (
        <div className="alert alert-error" role="alert">
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          id="department"
          label="Bölüm"
          value={form.department}
          onChange={update('department')}
          placeholder="Örn. Yazılım Mühendisliği"
          maxLength={DEPARTMENT_MAX}
          error={errors.department}
        />
        <TextField
          id="bio"
          label="Kendini tanıt"
          multiline
          rows={4}
          value={form.bio}
          onChange={update('bio')}
          placeholder="Örn. Matematik ve algoritma dersi verebilirim."
          maxLength={BIO_MAX}
          error={errors.bio}
          hint={`${form.bio.trim().length}/${BIO_MAX}`}
        />

        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Kaydediliyor…' : submitLabel}
          </button>
          {onCancel && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCancel}
              disabled={saving}
            >
              Vazgeç
            </button>
          )}
        </div>
      </form>
    </>
  )
}
