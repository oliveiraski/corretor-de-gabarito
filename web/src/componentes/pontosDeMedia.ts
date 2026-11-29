export type PontoMedia = { prova: string; data: string | null; media: number }

// so as provas com media, na ordem da data (sem data vai pro fim)
export function pontosDeMedia(provas: { titulo: string; data: string | null; media_10: number | null }[]): PontoMedia[] {
  return provas
    .filter((p) => p.media_10 !== null)
    .map((p, ordem) => ({ prova: p.titulo, data: p.data, media: p.media_10 as number, ordem }))
    .sort((a, b) => (a.data ?? '9999').localeCompare(b.data ?? '9999') || a.ordem - b.ordem)
}
