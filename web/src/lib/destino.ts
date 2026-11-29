// so aceita volta pra dentro do proprio app
export function destinoSeguro(volta: string | null) {
  return volta && volta.startsWith('/') && !volta.startsWith('//') ? volta : '/'
}
