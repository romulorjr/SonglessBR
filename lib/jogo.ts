import type { EstadoJogo, Tentativa } from "./tipos";

/** Duração (em segundos) do trecho liberado em cada etapa */
export const TRECHOS_SEGUNDOS = [0.5, 1, 2, 5, 10] as const;

/** Pontos ganhos ao acertar em cada etapa (mesmo índice de TRECHOS_SEGUNDOS) */
export const PONTOS_POR_ETAPA = [100, 80, 60, 40, 20] as const;

export const TOTAL_ETAPAS = TRECHOS_SEGUNDOS.length;

/** Primeiro dia do jogo (desafio #1), em UTC */
const INICIO_JOGO_UTC = Date.UTC(2026, 11, 1);
const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Segundos no formato brasileiro: 0.5 -> "0,5s", 2 -> "2s" */
export function formatarSegundos(segundos: number, casas?: number): string {
  const opcoes = casas === undefined
    ? { maximumFractionDigits: 1 }
    : { minimumFractionDigits: casas, maximumFractionDigits: casas };
  return `${segundos.toLocaleString("pt-BR", opcoes)}s`;
}

/** Data UTC atual no formato YYYY-MM-DD */
export function dataUTC(agora: Date = new Date()): string {
  return agora.toISOString().slice(0, 10);
}

/** Número do desafio para uma data YYYY-MM-DD (1 no primeiro dia do jogo) */
export function numeroDoDia(data: string): number {
  const ms = Date.parse(`${data}T00:00:00Z`);
  return Math.floor((ms - INICIO_JOGO_UTC) / MS_POR_DIA) + 1;
}

/** Minúsculas, sem acentos, sem pontuação e com espaços simples */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** id de catálogo a partir de título e artista: "tempo-perdido-legiao-urbana" */
export function idMusica(titulo: string, artista: string): string {
  return normalizar(`${titulo} ${artista}`).replace(/ /g, "-");
}

/** Etapa atual (0 a TOTAL_ETAPAS - 1): cada erro ou pulo avança uma etapa */
export function etapaAtual(tentativas: Tentativa[]): number {
  const falhas = tentativas.filter((t) => t.tipo !== "acerto").length;
  return Math.min(falhas, TOTAL_ETAPAS - 1);
}

/** Segundos liberados no estado atual (tudo liberado quando o jogo acaba) */
export function segundosLiberados(estado: EstadoJogo): number {
  if (estado.status !== "jogando") return TRECHOS_SEGUNDOS[TOTAL_ETAPAS - 1];
  return TRECHOS_SEGUNDOS[etapaAtual(estado.tentativas)];
}

export function pontuacao(estado: EstadoJogo): number {
  if (estado.status !== "venceu") return 0;
  return PONTOS_POR_ETAPA[etapaAtual(estado.tentativas)];
}

export function estadoInicial(data: string): EstadoJogo {
  return { data, tentativas: [], status: "jogando" };
}

/** Registra um palpite ou pulo e devolve o novo estado */
export function registrarTentativa(
  estado: EstadoJogo,
  tentativa: Tentativa,
): EstadoJogo {
  if (estado.status !== "jogando") return estado;
  const tentativas = [...estado.tentativas, tentativa];
  let status: EstadoJogo["status"] = "jogando";
  if (tentativa.tipo === "acerto") status = "venceu";
  else if (tentativas.length >= TOTAL_ETAPAS) status = "perdeu";
  return { ...estado, tentativas, status };
}

/** Encerra o jogo sem acerto (botão "Desistir") */
export function desistir(estado: EstadoJogo): EstadoJogo {
  if (estado.status !== "jogando") return estado;
  return { ...estado, status: "perdeu" };
}
