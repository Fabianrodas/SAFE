import { ApiRequestError } from './client'

export async function getCompanyOpenApiResponse<T>(
  read: () => Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  try {
    const { data, error, response } = await read()
    if (!response.ok || error !== undefined) {
      const envelope = typeof error === 'object' && error !== null
        ? (error as { error?: { message?: string; code?: string; field_errors?: Record<string, string[]> } }).error
        : undefined
      throw new ApiRequestError(
        envelope?.message ?? 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
        envelope?.code ?? 'REQUEST_FAILED',
        response.status,
        envelope?.field_errors,
      )
    }
    return data as T
  } catch (error) {
    if (error instanceof ApiRequestError) throw error
    throw new ApiRequestError(
      'No pudimos conectar con SAFE. Verifica tu conexión e intenta nuevamente.',
      'NETWORK_ERROR',
      0,
    )
  }
}
