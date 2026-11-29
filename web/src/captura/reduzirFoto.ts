// reduz a foto pra no maximo 2000px no lado maior e manda em jpeg 0.9
// from-image respeita a orientacao exif (foto de celular deitada)
export const LADO_MAXIMO = 2000

export async function reduzirFoto(arquivo: Blob, lado = LADO_MAXIMO): Promise<Blob> {
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Não deu para abrir este arquivo como imagem. Envie uma foto em JPEG ou PNG.')
  }
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * escala)
  const h = Math.round(bmp.height * escala)
  const tela = document.createElement('canvas')
  tela.width = w
  tela.height = h
  const ctx = tela.getContext('2d')
  if (!ctx) throw new Error('O navegador não conseguiu preparar a foto.')
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/jpeg', 0.9))
  if (!blob) throw new Error('O navegador não conseguiu preparar a foto.')
  return blob
}
