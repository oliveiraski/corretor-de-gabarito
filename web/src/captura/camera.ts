// valores da camera, ajustar depois de testar no celular de verdade
export const CAMERA = {
  // lado maior do quadro que vai pro detector
  ladoQuadro: 400,
  // intervalo minimo entre quadros (ms), uns 9 por segundo
  intervalo: 110,
  // o retangulo das marcas tem que ocupar isso da altura ou da largura do quadro
  pertoMin: 0.6,
  // quantos quadros seguidos parados pra disparar e quanto pode mexer (fracao da diagonal)
  quadrosEstaveis: 6,
  mexidaMax: 0.012,
  // variancia do laplaciano no quadro reduzido, dentro do cartao. abaixo disso ta tremido
  nitidezMin: 300,
  // quadros seguidos sem marca pra considerar que o cartao saiu
  quadrosFora: 4,
}

export function cameraPossivel() {
  return typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia
}
