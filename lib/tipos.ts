export const CATEGORIAS = [
  "MPB",
  "Rock Nacional",
  "Sertanejo",
  "Funk",
  "Trap",
  "Pop",
] as const;

export type Categoria = (typeof CATEGORIAS)[number];

export function ehCategoria(valor: unknown): valor is Categoria {
  return typeof valor === "string" && (CATEGORIAS as readonly string[]).includes(valor);
}

/** Item de data/musicas.json */
export interface MusicaCadastrada {
  /** Slug estável "titulo-artista"; é o que circula entre cliente e servidor */
  id: string;
  termoBusca: string;
  respostaTitulo: string;
  respostaArtista: string;
  categoria: Categoria;
  /** Termos extras de busca no autocomplete; não afetam a vitória */
  aliases: string[];
}

/** Item de GET /api/catalogo: só o necessário para o autocomplete */
export interface ItemCatalogo {
  id: string;
  titulo: string;
  artista: string;
  categoria: Categoria;
  aliases: string[];
}

/** Resposta de GET /api/musica-do-dia. Nada aqui pode identificar a música. */
export interface MusicaDoDia {
  /** Data UTC no formato YYYY-MM-DD */
  data: string;
  /** Número sequencial do desafio (1 = primeiro dia do jogo) */
  numeroDia: number;
  /** Caminho opaco do proxy: /api/audio/<token> */
  audioUrl: string;
}

/** Música do dia, revelada só no acerto ou na desistência */
export interface Revelacao {
  titulo: string;
  artista: string;
  artworkUrl: string | null;
  trackViewUrl: string | null;
}

/** Corpo de POST /api/chutar */
export interface PedidoChute {
  palpiteId?: string;
  desistir?: boolean;
  /** Data do desafio; só é aceita a de hoje ou a de ontem até 6h após a virada */
  data?: string;
  /** Jogo de uma categoria; sem ela, vale o jogo geral do dia */
  categoria?: string;
}

/** Resposta de POST /api/chutar */
export interface RespostaChute {
  /** Ausente quando o pedido é de desistência */
  correto?: boolean;
  revelar?: Revelacao;
}

export type TipoTentativa = "erro" | "pulo" | "acerto";

export interface Tentativa {
  tipo: TipoTentativa;
  /** id da música chutada (vazio quando é pulo) */
  texto: string;
}

export type StatusJogo = "jogando" | "venceu" | "perdeu";

/** Estado salvo no localStorage, um por dia */
export interface EstadoJogo {
  data: string;
  tentativas: Tentativa[];
  status: StatusJogo;
  /** Preenchido quando o jogo acaba e o servidor revela a música */
  revelacao?: Revelacao;
}
