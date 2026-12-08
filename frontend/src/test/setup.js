// Her testten önce yüklenir.
// - jest-dom: toBeInTheDocument, toHaveTextContent gibi ekran eşleştiricileri
// - cleanup: her testten sonra ekrana çizilen bileşenler temizlenir
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})
