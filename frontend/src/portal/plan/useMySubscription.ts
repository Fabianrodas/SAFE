import { useCallback, useEffect, useState } from 'react'
import { ApiRequestError, getMySubscription, type MySubscription } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'

let subscriptionRequest: { identity: string; promise: Promise<MySubscription> } | null = null

function loadSubscription(identity: string): Promise<MySubscription> {
  if (!subscriptionRequest || subscriptionRequest.identity !== identity) {
    const promise = getMySubscription().finally(() => {
      if (subscriptionRequest?.promise === promise) subscriptionRequest = null
    })
    subscriptionRequest = { identity, promise }
  }
  return subscriptionRequest.promise
}

export function useMySubscription() {
  const { user } = useAuth()
  const planSimulado = user?.role === 'EMPRESA' ? user.onboardingPlanCode : undefined
  const identity = user?.correo ?? 'sesion-empresa'
  const [subscription, setSubscription] = useState<MySubscription | null>(null)
  const [error, setError] = useState(false)
  const [billingMode, setBillingMode] = useState<'LOADING' | 'SIMULATED' | 'SUBSCRIPTION' | 'NO_SUBSCRIPTION' | 'ERROR'>(
    planSimulado ? 'SIMULATED' : 'LOADING',
  )
  const [loadedIdentity, setLoadedIdentity] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (planSimulado) {
      return
    }
    setLoadedIdentity(null)
    try {
      setSubscription(await loadSubscription(identity))
      setError(false)
      setBillingMode('SUBSCRIPTION')
    } catch (cause) {
      const notFound = cause instanceof ApiRequestError && cause.code === 'SUBSCRIPTION_NOT_FOUND'
      setSubscription(null)
      setError(!notFound)
      setBillingMode(notFound ? 'NO_SUBSCRIPTION' : 'ERROR')
    } finally {
      setLoadedIdentity(identity)
    }
  }, [identity, planSimulado])

  useEffect(() => {
    let active = true
    if (planSimulado) return () => { active = false }
    loadSubscription(identity).then((value) => {
      if (!active) return
      setSubscription(value)
      setError(false)
      setBillingMode('SUBSCRIPTION')
    }).catch((cause: unknown) => {
      if (!active) return
      const notFound = cause instanceof ApiRequestError && cause.code === 'SUBSCRIPTION_NOT_FOUND'
      setSubscription(null)
      setError(!notFound)
      setBillingMode(notFound ? 'NO_SUBSCRIPTION' : 'ERROR')
    }).finally(() => {
      if (active) setLoadedIdentity(identity)
    })
    return () => { active = false }
  }, [identity, planSimulado])

  const updateSubscription = useCallback((value: MySubscription) => {
    setSubscription(value)
    setError(false)
    setBillingMode('SUBSCRIPTION')
    setLoadedIdentity(identity)
  }, [identity])

  const isCurrentIdentity = loadedIdentity === identity
  const effectiveMode = planSimulado ? 'SIMULATED' : isCurrentIdentity ? billingMode : 'LOADING'

  return {
    subscription: planSimulado || !isCurrentIdentity ? null : subscription,
    loading: !planSimulado && !isCurrentIdentity,
    error: isCurrentIdentity && !planSimulado ? error : false,
    billingMode: effectiveMode,
    onboardingPlanCode: planSimulado,
    reload,
    setSubscription: updateSubscription,
  }
}
