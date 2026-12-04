import { buscarFaixa } from "@/lib/itunes";
import { dataUTC, normalizar } from "@/lib/jogo";
import { buscarPorId, lerCategoria, musicaDoDia } from "@/lib/servidor/catalogo";
import { datasAceitas } from "@/lib/servidor/datas";
import { consumir, ipDaRequisicao } from "@/lib/servidor/limite";
import type { MusicaCadastrada, PedidoChute, Revelacao, RespostaChute } from "@/lib/tipos";

export const dynamic = "force-dynamic";

const TAMANHO_MAXIMO_ID = 200;

function erro(status: number, mensagem: string, headers?: HeadersInit) {
  return Response.json({ erro: mensagem }, { status, headers });
}

async function revelar(musica: MusicaCadastrada): Promise<Revelacao> {
  const base = { titulo: musica.respostaTitulo, artista: musica.respostaArtista };
  try {
    const { artworkUrl, trackViewUrl } = await buscarFaixa(musica);
    return { ...base, artworkUrl, trackViewUrl };
  } catch (e) {
    // Sem iTunes ainda dá para revelar título e artista
    console.error("Falha ao buscar capa/link no reveal:", e);
    return { ...base, artworkUrl: null, trackViewUrl: null };
  }
}

/**
 * POST /api/chutar
 * { palpiteId } -> { correto, revelar? }. Acerta quem escolhe qualquer música
 * com o mesmo título normalizado da do dia; o reveal mostra sempre a do dia.
 * { desistir: true } -> { revelar }.
 * { categoria } opcional escolhe o jogo da categoria; sem ela, o jogo geral.
 */
export async function POST(request: Request) {
  const limite = consumir(ipDaRequisicao(request));
  if (!limite.permitido) {
    return erro(429, "Muitas tentativas. Espere um pouco.", {
      "Retry-After": String(limite.esperarSegundos),
    });
  }

  let corpo: PedidoChute;
  try {
    corpo = (await request.json()) as PedidoChute;
  } catch {
    return erro(400, "Corpo JSON inválido.");
  }
  if (typeof corpo !== "object" || corpo === null) return erro(400, "Corpo JSON inválido.");

  const { palpiteId, desistir, data: dataPedida } = corpo;

  // Sem categoria, vale o jogo geral do dia
  const leitura = lerCategoria(corpo.categoria);
  if (!leitura.ok) return erro(leitura.status, leitura.erro);

  // A data só escolhe entre os desafios ainda abertos; o padrão é hoje
  const data = dataPedida ?? dataUTC();
  if (typeof data !== "string" || !datasAceitas().includes(data)) {
    return erro(400, "Este desafio já foi encerrado.");
  }

  let doDia: MusicaCadastrada | null;
  try {
    doDia = musicaDoDia(data, leitura.categoria);
  } catch (e) {
    console.error("Falha ao escolher a música do dia:", e);
    return erro(500, "Erro interno.");
  }
  if (!doDia) return erro(404, "Ainda não há músicas nesta categoria.");

  const semCache = { headers: { "Cache-Control": "no-store" } };

  if (desistir === true) {
    const resposta: RespostaChute = { revelar: await revelar(doDia) };
    return Response.json(resposta, semCache);
  }

  if (typeof palpiteId !== "string" || palpiteId.length > TAMANHO_MAXIMO_ID) {
    return erro(400, "palpiteId inválido.");
  }

  const palpite = buscarPorId(palpiteId);
  const correto =
    palpite !== undefined &&
    normalizar(palpite.respostaTitulo) === normalizar(doDia.respostaTitulo);

  const resposta: RespostaChute = correto
    ? { correto: true, revelar: await revelar(doDia) }
    : { correto: false };
  return Response.json(resposta, semCache);
}
