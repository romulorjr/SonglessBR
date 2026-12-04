import musicasJson from "@/data/musicas.json";
import { numeroDoDia } from "@/lib/jogo";
import { ehCategoria, type Categoria, type MusicaCadastrada } from "@/lib/tipos";
import { hmac } from "./segredo";

export const musicas = musicasJson as MusicaCadastrada[];

const porId = new Map(musicas.map((m) => [m.id, m]));

export function buscarPorId(id: string): MusicaCadastrada | undefined {
  return porId.get(id);
}

const porCategoria = new Map<Categoria, MusicaCadastrada[]>();
for (const m of musicas) {
  const lista = porCategoria.get(m.categoria) ?? [];
  lista.push(m);
  porCategoria.set(m.categoria, lista);
}

/** Músicas do jogo: o catálogo inteiro (jogo geral) ou só as da categoria */
function musicasDoJogo(categoria?: Categoria): MusicaCadastrada[] {
  return categoria ? (porCategoria.get(categoria) ?? []) : musicas;
}

export function categoriaTemMusicas(categoria: Categoria): boolean {
  return musicasDoJogo(categoria).length > 0;
}

/**
 * Lê a categoria vinda de query string ou corpo JSON.
 * Ausente (undefined, null ou "") = jogo geral. Só aceita os valores exatos de CATEGORIAS.
 */
export function lerCategoria(
  valor: unknown,
): { ok: true; categoria?: Categoria } | { ok: false; status: 400 | 404; erro: string } {
  if (valor === undefined || valor === null || valor === "") return { ok: true };
  if (!ehCategoria(valor)) return { ok: false, status: 400, erro: "Categoria inválida." };
  if (!categoriaTemMusicas(valor)) {
    return { ok: false, status: 404, erro: "Ainda não há músicas nesta categoria." };
  }
  return { ok: true, categoria: valor };
}

const ordens = new Map<string, number[]>();

/**
 * Ordem das músicas de um jogo num ciclo de N dias (N = músicas do jogo).
 * Fisher-Yates com números tirados de HMAC(AUDIO_SECRET), então cada música
 * aparece uma vez por ciclo e a ordem não dá para prever sem o segredo.
 *
 * O jogo geral usa a mesma mensagem de antes das categorias ("ordem",
 * "ciclo:i"), para não mudar a música geral de nenhum dia. Cada categoria usa
 * um propósito próprio e o nome dela na mensagem: as ordens são independentes.
 */
function ordemDoCiclo(tamanho: number, ciclo: number, categoria?: Categoria): number[] {
  const chave = `${categoria ?? ""}|${ciclo}|${tamanho}`;
  const guardada = ordens.get(chave);
  if (guardada) return guardada;

  const ordem = Array.from({ length: tamanho }, (_, i) => i);
  for (let i = ordem.length - 1; i > 0; i--) {
    const sorteio = categoria
      ? hmac("ordem-categoria", `${categoria}:${ciclo}:${i}`)
      : hmac("ordem", `${ciclo}:${i}`);
    const j = sorteio.readUInt32BE(0) % (i + 1);
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
  }
  ordens.set(chave, ordem);
  return ordem;
}

/** Posição na ordem embaralhada do ciclo em que o dia cai */
function sortear(lista: MusicaCadastrada[], data: string, categoria?: Categoria) {
  const n = lista.length;
  const dia = numeroDoDia(data) - 1;
  const ciclo = Math.floor(dia / n);
  const posicao = ((dia % n) + n) % n;
  return { ordem: ordemDoCiclo(n, ciclo, categoria), posicao };
}

/**
 * Música do desafio de uma data YYYY-MM-DD.
 *
 * Sem categoria, é o jogo geral (sempre existe). Com categoria, nunca é a
 * música do jogo geral do mesmo dia. Se o sorteio da categoria cair nela, usa
 * a próxima da ordem do ciclo. Devolve null quando não sobra nenhuma música,
 * por exemplo numa categoria de 1 música que é a do jogo geral.
 */
export function musicaDoDia(data: string): MusicaCadastrada;
export function musicaDoDia(data: string, categoria?: Categoria): MusicaCadastrada | null;
export function musicaDoDia(data: string, categoria?: Categoria): MusicaCadastrada | null {
  if (!categoria) {
    if (musicas.length === 0) throw new Error("Catálogo vazio");
    const { ordem, posicao } = sortear(musicas, data);
    return musicas[ordem[posicao]];
  }

  const lista = musicasDoJogo(categoria);
  const geral = musicaDoDia(data);
  const disponiveis = lista.filter((m) => m.id !== geral.id);
  if (disponiveis.length === 0) return null;

  // O sorteio usa a lista inteira da categoria, para a ordem não mudar nos
  // dias em que a música geral é de outra categoria
  const { ordem, posicao } = sortear(lista, data, categoria);
  for (let passo = 0; passo < ordem.length; passo++) {
    const candidata = lista[ordem[(posicao + passo) % ordem.length]];
    if (candidata.id !== geral.id) return candidata;
  }
  return null;
}
