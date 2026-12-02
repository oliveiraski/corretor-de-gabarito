// valores da camera, ajustar depois de testar no celular de verdade
export const CAMERA = {
  // lado maior do quadro que vai pro detector
  ladoQuadro: 400,
  // intervalo minimo entre quadros (ms), uns 9 por segundo
  intervalo: 110,
  // o retangulo das marcas tem que ocupar isso da altura ou da largura do quadro
  pertoMin: 0.55,
  // quantos quadros seguidos parados pra disparar e quanto pode mexer (fracao da diagonal)
  // com o celular na mao 0.012 demorava, a nitidez ja barra a foto tremida
  quadrosEstaveis: 5,
  mexidaMax: 0.02,
  // variancia do laplaciano no quadro reduzido, dentro do cartao. abaixo disso ta tremido.
  // depende de quanta coisa impressa tem no cartao: no s26, cartao de 5 questoes nitido deu ~150,
  // o mesmo desfocado 69, e cartao de 20 questoes passa de 1000. por isso 100 e nao 300
  nitidezMin: 100,
  // se ficar parado mais esse tanto de quadros, aceita ate nitidezMinParado (cartao quase em branco)
  quadrosPaciencia: 6,
  nitidezMinParado: 50,
  // quadros seguidos sem marca pra considerar que o cartao saiu
  quadrosFora: 4,
}

export function cameraPossivel() {
  return typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia
}
