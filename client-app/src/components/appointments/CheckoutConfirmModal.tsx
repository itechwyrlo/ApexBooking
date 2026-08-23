import { useEffect, useState } from 'react'
import axios from 'axios'
import { Modal } from '../common/Modal'
import { Button } from '../common/Button'
import { useToast } from '../../hooks/useToast'
import { checkoutBooking, getCheckoutDetails } from '../../services/bookingService'
import type { ICheckoutDetails } from '../../interfaces/ICheckoutDetails'

interface ICheckoutConfirmModalProps {
  bookingId: string | null
  onClose: () => void
  onCompleted: () => void
}

function formatAmount(amount: number, currencyCode: string): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode }).format(amount)
}

function extractErrorDetail(error: unknown): string | undefined {
  return axios.isAxiosError(error) ? (error.response?.data as { detail?: string } | undefined)?.detail : undefined
}

// Mirrors the confirm-checkout step of AdmitScanModal (same fields, same wording), so the
// Appointments/Calendar "Complete" action surfaces the same paid-online/left-to-pay figures and
// goes through the same guarded checkout command as the QR flow, instead of the old unguarded
// Complete/CompleteService fallback.
export function CheckoutConfirmModal({ bookingId, onClose, onCompleted }: ICheckoutConfirmModalProps) {
  const { showToast } = useToast()
  const [checkoutDetails, setCheckoutDetails] = useState<ICheckoutDetails | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  useEffect(() => {
    if (!bookingId) {
      setCheckoutDetails(null)
      return
    }

    let cancelled = false
    getCheckoutDetails(bookingId)
      .then((details) => {
        if (!cancelled) setCheckoutDetails(details)
      })
      .catch((error) => {
        if (cancelled) return
        showToast('error', extractErrorDetail(error) ?? 'Could not load checkout details. Please try again.')
        onClose()
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId])

  const handleConfirm = async () => {
    if (!checkoutDetails) return

    setIsProcessing(true)
    try {
      const result = await checkoutBooking(checkoutDetails.bookingId)
      showToast('success', `${result.bookingReference} completed.`)
      onCompleted()
    } catch (error) {
      showToast('error', extractErrorDetail(error) ?? 'This checkout could not be confirmed. Please try again.')
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <Modal
      isOpen={bookingId !== null}
      title="Confirm Checkout"
      onClose={onClose}
      footer={
        checkoutDetails ? (
          <div className="d-flex justify-content-end gap-2">
            <Button variant="outline-secondary" onClick={onClose} disabled={isProcessing}>
              Cancel
            </Button>
            <Button onClick={handleConfirm} isLoading={isProcessing}>
              Confirm Checkout
            </Button>
          </div>
        ) : undefined
      }
    >
      {checkoutDetails ? (
        <dl className="row small mb-0 gy-1">
          <dt className="col-4 text-muted fw-normal">Customer</dt>
          <dd className="col-8 mb-0">{checkoutDetails.customerName}</dd>

          <dt className="col-4 text-muted fw-normal">Service</dt>
          <dd className="col-8 mb-0">{checkoutDetails.serviceName}</dd>

          <dt className="col-4 text-muted fw-normal">Team Member</dt>
          <dd className="col-8 mb-0">{checkoutDetails.staffName}</dd>

          <dt className="col-4 text-muted fw-normal">Paid online</dt>
          <dd className="col-8 mb-0">{formatAmount(checkoutDetails.amountPaidOnline, checkoutDetails.currencyCode)}</dd>

          <dt className="col-4 text-muted fw-normal">Left to pay</dt>
          <dd className="col-8 mb-0 fw-semibold">{formatAmount(checkoutDetails.remainingBalance, checkoutDetails.currencyCode)}</dd>
        </dl>
      ) : (
        <p className="text-muted small mb-0">Loading checkout details…</p>
      )}
    </Modal>
  )
}
