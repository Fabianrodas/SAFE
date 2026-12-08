/**
 * Comparte lecturas simultáneas de un mismo recurso y empresa. Solo conserva consultas
 * en curso: al terminar hay que consultar de nuevo para ver cambios fuera de esta vista.
 */
export function createCompanyRequests<T>() {
  const companies = new Map<string | null, Map<string, Promise<T>>>()

  return {
    read(companyId: string | null, resource: string, load: () => Promise<T>): Promise<T> {
      const pendingByResource = companies.get(companyId) ?? new Map<string, Promise<T>>()
      const existing = pendingByResource.get(resource)
      if (existing) return existing

      const pending = load().finally(() => {
        pendingByResource.delete(resource)
        if (pendingByResource.size === 0 && companies.get(companyId) === pendingByResource) {
          companies.delete(companyId)
        }
      })
      pendingByResource.set(resource, pending)
      companies.set(companyId, pendingByResource)
      return pending
    },

    invalidate(companyId: string | null) {
      companies.delete(companyId)
    },
  }
}
